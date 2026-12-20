const express = require('express');
const mongoose = require('mongoose');

const Department = require('../models/Department');
const Rating = require('../models/Rating');
const { authenticateToken, optionalAuthentication } = require('../middleware/auth');
const { recordActivity } = require('../services/activityService');
const { asyncRoute, toPositiveInteger } = require('../utils/http');

const router = express.Router();

router.post('/', authenticateToken, asyncRoute(async (req, res) => {
    const body = req.body || {};
    const departmentId = toPositiveInteger(body.departmentId);
    const rating = Number(body.rating);
    const reviewerName = body.reviewerName === undefined ? body.name : body.reviewerName;
    const review = body.review === undefined ? body.message : body.review;

    if (!departmentId) return res.status(400).json({ error: 'Choose a valid department.' });
    if (!Number.isInteger(rating) || rating < 1 || rating > 10) {
        return res.status(400).json({ error: 'Rating must be a whole number between 1 and 10.' });
    }
    if ((reviewerName !== undefined && typeof reviewerName !== 'string') || (review !== undefined && typeof review !== 'string')) {
        return res.status(400).json({ error: 'Name and review must be text.' });
    }
    if (reviewerName && reviewerName.trim().length > 80) {
        return res.status(400).json({ error: 'Name must be 80 characters or fewer.' });
    }
    if (review && review.trim().length > 1000) {
        return res.status(400).json({ error: 'Review must be 1000 characters or fewer.' });
    }

    const department = await Department.findOne({ id: departmentId, status: 'active' }).select('id name').lean();
    if (!department) return res.status(404).json({ error: 'Department not found.' });
    if (await Rating.exists({ departmentId, userId: req.user.id })) {
        return res.status(409).json({ error: 'You have already rated this department.' });
    }

    let result;
    try {
        result = await Rating.create({
            departmentId: department.id,
            departmentName: department.name,
            userId: new mongoose.Types.ObjectId(req.user.id),
            reviewerName: reviewerName ? reviewerName.trim() : req.user.name,
            rating,
            review: review ? review.trim() : ''
        });
    } catch (error) {
        if (error && error.code === 11000) {
            return res.status(409).json({ error: 'You have already rated this department.' });
        }
        throw error;
    }
    await recordActivity({
        user: req.user,
        action: 'rating.created',
        entityType: 'rating',
        entityId: result._id,
        description: `Rated ${department.name}`,
        metadata: { rating }
    });

    res.status(201).json({
        id: String(result._id),
        departmentId: result.departmentId,
        departmentName: result.departmentName,
        reviewerName: result.reviewerName,
        rating: result.rating,
        review: result.review,
        createdAt: result.createdAt
    });
}));

router.put('/:departmentId', authenticateToken, asyncRoute(async (req, res) => {
    const departmentId = toPositiveInteger(req.params.departmentId);
    const rating = Number(req.body && req.body.rating);
    const review = req.body && (req.body.review === undefined ? req.body.message : req.body.review);
    if (!departmentId) return res.status(400).json({ error: 'Department ID must be a positive integer.' });
    if (!Number.isInteger(rating) || rating < 1 || rating > 10) {
        return res.status(400).json({ error: 'Rating must be a whole number between 1 and 10.' });
    }
    if (review !== undefined && (typeof review !== 'string' || review.length > 1000)) {
        return res.status(400).json({ error: 'Review must be text of 1000 characters or fewer.' });
    }

    const existing = await Rating.findOne({ departmentId, userId: req.user.id });
    if (!existing) return res.status(404).json({ error: 'You have not rated this department yet.' });
    existing.rating = rating;
    existing.review = typeof review === 'string' ? review.trim() : '';
    await existing.save();
    await recordActivity({
        user: req.user,
        action: 'rating.updated',
        entityType: 'rating',
        entityId: existing._id,
        description: `Updated rating for ${existing.departmentName}`,
        metadata: { rating }
    });
    res.json({
        id: String(existing._id),
        departmentId: existing.departmentId,
        departmentName: existing.departmentName,
        rating: existing.rating,
        review: existing.review,
        createdAt: existing.createdAt
    });
}));

router.get('/summary', asyncRoute(async (_req, res) => {
    const rows = await Rating.aggregate([
        {
            $group: {
                _id: '$departmentId',
                department: { $first: '$departmentName' },
                averageRating: { $avg: '$rating' },
                totalReviews: { $sum: 1 }
            }
        },
        { $sort: { totalReviews: -1, department: 1 } }
    ]);

    res.json(rows.map((row) => ({
        departmentId: row._id,
        department: row.department,
        averageRating: Math.round(row.averageRating * 10) / 10,
        totalReviews: row.totalReviews
    })));
}));

router.get('/:departmentId', optionalAuthentication, asyncRoute(async (req, res) => {
    const departmentId = toPositiveInteger(req.params.departmentId);
    if (!departmentId) return res.status(400).json({ error: 'Department ID must be a positive integer.' });

    const [summary] = await Rating.aggregate([
        { $match: { departmentId } },
        {
            $group: {
                _id: '$departmentId',
                department: { $first: '$departmentName' },
                averageRating: { $avg: '$rating' },
                totalReviews: { $sum: 1 }
            }
        }
    ]);
    const [reviews, myRating] = await Promise.all([
        Rating.find({ departmentId })
        .sort({ createdAt: -1 })
        .limit(50)
        .select('reviewerName rating review createdAt')
        .lean(),
        req.user ? Rating.findOne({ departmentId, userId: req.user.id }).select('rating review createdAt updatedAt').lean() : null
    ]);

    res.json({
        departmentId,
        department: summary ? summary.department : null,
        averageRating: summary ? Math.round(summary.averageRating * 10) / 10 : 0,
        totalReviews: summary ? summary.totalReviews : 0,
        reviews: reviews.map(({ _id, ...review }) => ({ id: String(_id), ...review })),
        myRating: myRating ? {
            rating: myRating.rating,
            review: myRating.review,
            updatedAt: myRating.updatedAt
        } : null
    });
}));

module.exports = router;
