const express = require('express');
const mongoose = require('mongoose');

const Department = require('../models/Department');
const Floor = require('../models/Floor');
const Navigation = require('../models/Navigation');
const { authenticateToken, authorizeRoles, optionalAuthentication } = require('../middleware/auth');
const { recordActivity } = require('../services/activityService');
const { buildRoute } = require('../routing');
const { asyncRoute, toPositiveInteger } = require('../utils/http');

const router = express.Router();

async function calculateNavigation(fromId, toId, accessibilityOptions = {}) {
    const [from, to, floorMaps] = await Promise.all([
        Department.findOne({ id: fromId, status: 'active' }).select('-_id -__v').lean(),
        Department.findOne({ id: toId, status: 'active' }).select('-_id -__v').lean(),
        Floor.find().lean()
    ]);

    if (!from || !to) {
        const error = new Error('Choose a valid active start and destination.');
        error.status = 400;
        throw error;
    }
    if (from.id === to.id) {
        const error = new Error('Start and destination are the same place.');
        error.status = 400;
        throw error;
    }

    const floorOf = (floorNumber) => floorMaps.find((floor) => floor.floorNumber === floorNumber);
    const route = buildRoute(from, to, floorOf, accessibilityOptions);
    return { from, to, route };
}

function routeResponse({ from, to, route }) {
    return { from, to, ...route };
}

router.get('/route', asyncRoute(async (req, res) => {
    const fromId = toPositiveInteger(req.query.from);
    const toId = toPositiveInteger(req.query.to);
    if (!fromId || !toId) {
        return res.status(400).json({ error: 'Choose a valid start and destination.' });
    }

    const accessibilityOptions = {
        wheelchairAccessible: req.query.wheelchairAccessible === 'true'
    };
    res.json(routeResponse(await calculateNavigation(fromId, toId, accessibilityOptions)));
}));

router.post('/', optionalAuthentication, asyncRoute(async (req, res) => {
    const fromId = toPositiveInteger(req.body && req.body.from);
    const toId = toPositiveInteger(req.body && (req.body.destinationDepartmentId || req.body.to));
    if (!fromId || !toId) {
        return res.status(400).json({ error: 'Starting location and destination are required.' });
    }

    const accessible = req.body.accessibilityOptions || {};
    if (typeof accessible.wheelchairAccessible !== 'undefined' && typeof accessible.wheelchairAccessible !== 'boolean') {
        return res.status(400).json({ error: 'wheelchairAccessible must be a boolean.' });
    }
    if (typeof accessible.avoidStairs !== 'undefined' && typeof accessible.avoidStairs !== 'boolean') {
        return res.status(400).json({ error: 'avoidStairs must be a boolean.' });
    }

    const calculated = await calculateNavigation(fromId, toId, accessible);
    const floor = await Floor.findOne({ floorNumber: calculated.to.floor }).select('floorNumber').lean();
    if (!floor) return res.status(500).json({ error: 'Destination floor configuration is missing.' });

    const saved = await Navigation.create({
        userId: req.user ? new mongoose.Types.ObjectId(req.user.id) : null,
        startLocationId: calculated.from.id,
        startLocationName: calculated.from.name,
        destinationDepartmentId: calculated.to.id,
        destinationDepartmentName: calculated.to.name,
        selectedFloor: floor.floorNumber,
        segments: calculated.route.segments.map((segment) => ({
            floor: segment.floor,
            points: segment.points.map(([x, y]) => ({ x, y }))
        })),
        distance: calculated.route.distance,
        estimatedWalkingTime: calculated.route.minutes,
        instructions: calculated.route.steps,
        accessibilityOptions: {
            wheelchairAccessible: accessible.wheelchairAccessible === true,
            avoidStairs: accessible.avoidStairs !== false
        }
    });
    await recordActivity({
        user: req.user,
        action: 'navigation.created',
        entityType: 'navigation',
        entityId: saved._id,
        description: `${calculated.from.name} to ${calculated.to.name}`,
        metadata: { distance: calculated.route.distance, minutes: calculated.route.minutes }
    });

    res.status(201).json({
        id: String(saved._id),
        from: calculated.from,
        to: calculated.to,
        ...calculated.route,
        accessibilityOptions: saved.accessibilityOptions
    });
}));

router.get('/mine', authenticateToken, asyncRoute(async (req, res) => {
    const history = await Navigation.find({ userId: req.user.id })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
    res.json(history.map(({ _id, __v, ...item }) => ({ id: String(_id), ...item })));
}));

router.get('/:id', optionalAuthentication, asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ error: 'Navigation ID is invalid.' });
    }

    const navigation = await Navigation.findById(req.params.id).lean();
    if (!navigation) return res.status(404).json({ error: 'Navigation record not found.' });
    if (navigation.userId && (!req.user || (String(navigation.userId) !== req.user.id && req.user.role !== 'admin'))) {
        return res.status(403).json({ error: 'You cannot access this navigation record.' });
    }

    const response = {
        id: String(navigation._id),
        from: { id: navigation.startLocationId, name: navigation.startLocationName },
        to: { id: navigation.destinationDepartmentId, name: navigation.destinationDepartmentName },
        segments: navigation.segments.map((segment) => ({
            floor: segment.floor,
            points: segment.points.map((point) => [point.x, point.y])
        })),
        distance: navigation.distance,
        minutes: navigation.estimatedWalkingTime,
        steps: navigation.instructions,
        selectedFloor: navigation.selectedFloor,
        accessibilityOptions: navigation.accessibilityOptions,
        createdAt: navigation.createdAt
    };
    res.json(response);
}));

router.get('/', authenticateToken, authorizeRoles('admin'), asyncRoute(async (_req, res) => {
    const records = await Navigation.find().sort({ createdAt: -1 }).limit(200).lean();
    res.json(records.map(({ _id, __v, ...record }) => ({ id: String(_id), ...record })));
}));

module.exports = router;
