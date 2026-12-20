const express = require('express');

const Counter = require('../models/Counter');
const Department = require('../models/Department');
const Floor = require('../models/Floor');
const Rating = require('../models/Rating');
const SearchLog = require('../models/SearchLog');
const { authenticateToken, authorizeRoles, optionalAuthentication } = require('../middleware/auth');
const { recordActivity } = require('../services/activityService');
const { buildWalkablePaths } = require('../services/mapService');
const { asyncRoute, escapeRegex, toPositiveInteger } = require('../utils/http');

const router = express.Router();
const editableFields = [
    'name', 'description', 'floor', 'wing', 'room', 'x', 'y',
    'category', 'hours', 'isOpen24Hours', 'phone', 'email', 'status'
];

function pickEditableFields(body) {
    const data = {};
    for (const field of editableFields) {
        if (Object.prototype.hasOwnProperty.call(body, field)) data[field] = body[field];
    }
    return data;
}

async function ratingSummary(departmentId) {
    const [summary] = await Rating.aggregate([
        { $match: { departmentId } },
        { $group: { _id: '$departmentId', averageRating: { $avg: '$rating' }, totalReviews: { $sum: 1 } } }
    ]);
    return {
        averageRating: summary ? Math.round(summary.averageRating * 10) / 10 : 0,
        totalReviews: summary ? summary.totalReviews : 0
    };
}

async function syncFloorMap(floorNumber) {
    const [floor, departments] = await Promise.all([
        Floor.findOne({ floorNumber }).lean(),
        Department.find({ floor: floorNumber, status: 'active' }).select('id x y').lean()
    ]);
    if (!floor) return;

    await Floor.updateOne(
        { floorNumber },
        {
            $set: {
                departmentIds: await Department.find({ floor: floorNumber }).distinct('id'),
                walkablePaths: buildWalkablePaths(departments)
            }
        }
    );
}

router.get('/', optionalAuthentication, asyncRoute(async (req, res) => {
    const filter = {};
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const status = req.query.status || 'active';

    if (q) {
        const search = new RegExp(escapeRegex(q), 'i');
        filter.$or = ['name', 'category', 'description', 'room', 'wing'].map((field) => ({ [field]: search }));
    }

    if (req.query.floor !== undefined && req.query.floor !== '') {
        const floor = Number(req.query.floor);
        if (!Number.isInteger(floor) || floor < 0) {
            return res.status(400).json({ error: 'Floor must be a non-negative integer.' });
        }
        filter.floor = floor;
    }

    if (req.query.wing !== undefined && req.query.wing !== '') {
        if (typeof req.query.wing !== 'string' || req.query.wing.trim().length > 20) {
            return res.status(400).json({ error: 'Wing must be a text value of 20 characters or fewer.' });
        }
        filter.wing = req.query.wing.trim();
    }

    if (!['active', 'inactive', 'all'].includes(status)) {
        return res.status(400).json({ error: 'Status must be active, inactive, or all.' });
    }
    if (status !== 'active' && (!req.user || req.user.role !== 'admin')) {
        return res.status(403).json({ error: 'Only administrators can view inactive departments.' });
    }
    if (status !== 'all') filter.status = status;

    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 100);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        return res.status(400).json({ error: 'Page must be positive and limit must be between 1 and 100.' });
    }

    const [total, departments] = await Promise.all([
        Department.countDocuments(filter),
        Department.find(filter).sort({ floor: 1, name: 1 }).skip((page - 1) * limit).limit(limit).lean()
    ]);
    res.set('X-Total-Count', String(total));
    res.set('X-Page', String(page));
    res.set('X-Page-Size', String(limit));

    if (q) {
        SearchLog.create({ query: q, results: total })
            .catch((error) => console.error('Could not write search log:', error.message));
    }
    res.json(departments.map(({ __v, ...department }) => department));
}));

router.get('/:id', optionalAuthentication, asyncRoute(async (req, res) => {
    const id = toPositiveInteger(req.params.id);
    if (!id) return res.status(400).json({ error: 'Department ID must be a positive integer.' });

    const department = await Department.findOne({ id }).lean();
    if (!department) return res.status(404).json({ error: 'Department not found.' });
    if (department.status !== 'active' && (!req.user || req.user.role !== 'admin')) {
        return res.status(404).json({ error: 'Department not found.' });
    }

    const { __v, ...result } = department;
    res.json({ ...result, ...(await ratingSummary(id)) });
}));

router.post('/', authenticateToken, authorizeRoles('admin'), asyncRoute(async (req, res) => {
    const data = pickEditableFields(req.body || {});
    if (!Number.isInteger(data.floor) || data.floor < 0) {
        return res.status(400).json({ error: 'A valid floor number is required.' });
    }
    if (!(await Floor.exists({ floorNumber: data.floor }))) {
        return res.status(400).json({ error: 'Choose a floor that exists.' });
    }

    const highest = await Department.findOne().sort({ id: -1 }).select('id').lean();
    await Counter.updateOne(
        { _id: 'departments' },
        { $max: { sequence: highest ? highest.id : 0 } },
        { upsert: true }
    );
    const counter = await Counter.findOneAndUpdate(
        { _id: 'departments' },
        { $inc: { sequence: 1 } },
        { new: true, upsert: true }
    );

    const department = await Department.create({ ...data, id: counter.sequence });
    await syncFloorMap(department.floor);
    await recordActivity({
        user: req.user,
        action: 'department.created',
        entityType: 'department',
        entityId: department.id,
        description: `Added ${department.name}`,
        metadata: { floor: department.floor, wing: department.wing }
    });
    const { __v, ...result } = department.toObject();
    res.status(201).json({ ...result, averageRating: 0, totalReviews: 0 });
}));

router.put('/:id', authenticateToken, authorizeRoles('admin'), asyncRoute(async (req, res) => {
    const id = toPositiveInteger(req.params.id);
    if (!id) return res.status(400).json({ error: 'Department ID must be a positive integer.' });

    const existing = await Department.findOne({ id });
    if (!existing) return res.status(404).json({ error: 'Department not found.' });

    const data = pickEditableFields(req.body || {});
    if (data.floor !== undefined) {
        if (!Number.isInteger(data.floor) || data.floor < 0 || !(await Floor.exists({ floorNumber: data.floor }))) {
            return res.status(400).json({ error: 'Choose a valid floor that exists.' });
        }
    }

    const department = await Department.findOneAndUpdate(
        { id },
        { $set: data },
        { new: true, runValidators: true }
    ).lean();

    if (existing.floor !== department.floor) {
        await syncFloorMap(existing.floor);
    }
    await syncFloorMap(department.floor);
    await recordActivity({
        user: req.user,
        action: 'department.updated',
        entityType: 'department',
        entityId: id,
        description: `Updated ${department.name}`,
        metadata: { floor: department.floor, wing: department.wing, status: department.status }
    });

    const { __v, ...result } = department;
    res.json({ ...result, ...(await ratingSummary(id)) });
}));

router.delete('/:id', authenticateToken, authorizeRoles('admin'), asyncRoute(async (req, res) => {
    const id = toPositiveInteger(req.params.id);
    if (!id) return res.status(400).json({ error: 'Department ID must be a positive integer.' });

    const department = await Department.findOneAndDelete({ id });
    if (!department) return res.status(404).json({ error: 'Department not found.' });
    await Floor.updateMany({}, { $pull: { departmentIds: id } });
    await syncFloorMap(department.floor);
    await recordActivity({
        user: req.user,
        action: 'department.deleted',
        entityType: 'department',
        entityId: id,
        description: `Deleted ${department.name}`
    });
    res.status(204).end();
}));

module.exports = router;
