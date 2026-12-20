const express = require('express');
const mongoose = require('mongoose');

const ActivityLog = require('../models/ActivityLog');
const Department = require('../models/Department');
const Navigation = require('../models/Navigation');
const Rating = require('../models/Rating');
const User = require('../models/User');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { recordActivity } = require('../services/activityService');
const { asyncRoute } = require('../utils/http');

const router = express.Router();

router.use(authenticateToken, authorizeRoles('admin'));

function pagination(query) {
    const page = Number(query.page || 1);
    const limit = Number(query.limit || 25);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        return null;
    }
    return { page, limit, skip: (page - 1) * limit };
}

router.get('/users', asyncRoute(async (req, res) => {
    const paging = pagination(req.query);
    if (!paging) return res.status(400).json({ error: 'Page must be positive and limit must be between 1 and 100.' });
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const filter = q ? {
        $or: [
            { name: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
            { email: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }
        ]
    } : {};

    const [total, users] = await Promise.all([
        User.countDocuments(filter),
        User.find(filter).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit)
            .select('name email role isActive createdAt')
            .lean()
    ]);
    res.json({
        items: users.map(({ _id, ...user }) => ({ id: String(_id), ...user })),
        total,
        page: paging.page,
        limit: paging.limit
    });
}));

router.patch('/users/:id', asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'User ID is invalid.' });
    const updates = {};
    if (req.body.role !== undefined) {
        if (!['user', 'admin'].includes(req.body.role)) return res.status(400).json({ error: 'Role must be user or admin.' });
        updates.role = req.body.role;
    }
    if (req.body.isActive !== undefined) {
        if (typeof req.body.isActive !== 'boolean') return res.status(400).json({ error: 'isActive must be a boolean.' });
        updates.isActive = req.body.isActive;
    }
    if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Provide a role or isActive update.' });

    const target = await User.findById(req.params.id).select('name role isActive');
    if (!target) return res.status(404).json({ error: 'User not found.' });
    const removesAdmin = target.role === 'admin' && (
        updates.role === 'user' || updates.isActive === false
    );
    if (String(target._id) === req.user.id && removesAdmin) {
        return res.status(400).json({ error: 'You cannot remove your own administrator access.' });
    }
    if (removesAdmin) {
        const activeAdmins = await User.countDocuments({ role: 'admin', isActive: true });
        if (activeAdmins <= 1) return res.status(409).json({ error: 'The last active administrator cannot be disabled or demoted.' });
    }

    Object.assign(target, updates);
    await target.save();
    await recordActivity({
        user: req.user,
        action: 'user.updated',
        entityType: 'user',
        entityId: target._id,
        description: `Updated account for ${target.name}`,
        metadata: updates
    });
    res.json({ id: String(target._id), name: target.name, role: target.role, isActive: target.isActive });
}));

router.get('/ratings', asyncRoute(async (req, res) => {
    const paging = pagination(req.query);
    if (!paging) return res.status(400).json({ error: 'Page must be positive and limit must be between 1 and 100.' });
    const [total, ratings] = await Promise.all([
        Rating.countDocuments(),
        Rating.find().sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit)
            .select('departmentId departmentName reviewerName rating review createdAt userId')
            .lean()
    ]);
    res.json({
        items: ratings.map(({ _id, ...rating }) => ({ id: String(_id), ...rating })),
        total,
        page: paging.page,
        limit: paging.limit
    });
}));

router.delete('/ratings/:id', asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Rating ID is invalid.' });
    const rating = await Rating.findByIdAndDelete(req.params.id);
    if (!rating) return res.status(404).json({ error: 'Rating not found.' });
    await recordActivity({
        user: req.user,
        action: 'rating.deleted',
        entityType: 'rating',
        entityId: rating._id,
        description: `Removed a review for ${rating.departmentName}`
    });
    res.status(204).end();
}));

router.get('/navigation', asyncRoute(async (req, res) => {
    const paging = pagination(req.query);
    if (!paging) return res.status(400).json({ error: 'Page must be positive and limit must be between 1 and 100.' });
    const [total, navigation] = await Promise.all([
        Navigation.countDocuments(),
        Navigation.find().sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean()
    ]);
    res.json({
        items: navigation.map(({ _id, __v, ...record }) => ({ id: String(_id), ...record })),
        total,
        page: paging.page,
        limit: paging.limit
    });
}));

router.get('/activity', asyncRoute(async (req, res) => {
    const paging = pagination(req.query);
    if (!paging) return res.status(400).json({ error: 'Page must be positive and limit must be between 1 and 100.' });
    const [total, activities] = await Promise.all([
        ActivityLog.countDocuments(),
        ActivityLog.find().sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit).lean()
    ]);
    res.json({
        items: activities.map(({ _id, __v, ...activity }) => ({ id: String(_id), ...activity })),
        total,
        page: paging.page,
        limit: paging.limit
    });
}));

router.get('/database', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
        connected,
        database: connected ? mongoose.connection.name : null,
        state: mongoose.connection.readyState
    });
});

router.get('/reports', asyncRoute(async (_req, res) => {
    const [departmentsByFloor, ratingDistribution, navigationTotals] = await Promise.all([
        Department.aggregate([
            { $match: { status: 'active' } },
            { $group: { _id: '$floor', departments: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ]),
        Rating.aggregate([
            { $group: { _id: '$rating', total: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ]),
        Navigation.aggregate([
            { $group: { _id: null, total: { $sum: 1 }, averageDistance: { $avg: '$distance' }, averageTime: { $avg: '$estimatedWalkingTime' } } }
        ])
    ]);
    res.json({
        departmentsByFloor: departmentsByFloor.map(({ _id, departments }) => ({ floor: _id, departments })),
        ratingDistribution: ratingDistribution.map(({ _id, total }) => ({ rating: _id, total })),
        navigation: navigationTotals.length ? {
            total: navigationTotals[0].total,
            averageDistance: Math.round(navigationTotals[0].averageDistance),
            averageTime: Math.round(navigationTotals[0].averageTime * 10) / 10
        } : { total: 0, averageDistance: 0, averageTime: 0 }
    });
}));

module.exports = router;
