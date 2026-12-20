const express = require('express');

const Department = require('../models/Department');
const Floor = require('../models/Floor');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { recordActivity } = require('../services/activityService');
const { asyncRoute } = require('../utils/http');

const router = express.Router();

async function floorWithDepartments(floor) {
    const departments = await Department.find({
        id: { $in: floor.departmentIds },
        status: 'active'
    }).sort({ name: 1 }).select('-_id -__v').lean();

    return {
        floorNumber: floor.floorNumber,
        name: floor.name,
        departmentIds: departments.map((department) => department.id),
        departments,
        liftLocations: floor.liftLocations || [],
        staircaseLocations: floor.staircaseLocations || [],
        entranceLocations: floor.entranceLocations || [],
        exitLocations: floor.exitLocations || [],
        emergencyLocations: floor.emergencyLocations || [],
        walkablePaths: floor.walkablePaths || [],
        mapInfo: floor.mapInfo || { width: 100, height: 100, corridor: [44, 44, 12, 12] }
    };
}

router.get('/', asyncRoute(async (_req, res) => {
    const floors = await Floor.find().sort({ floorNumber: 1 }).lean();
    res.json(await Promise.all(floors.map(floorWithDepartments)));
}));

router.get('/:id', asyncRoute(async (req, res) => {
    const floorNumber = Number(req.params.id);
    if (!Number.isInteger(floorNumber) || floorNumber < 0) {
        return res.status(400).json({ error: 'Floor ID must be a non-negative integer.' });
    }

    const floor = await Floor.findOne({ floorNumber }).lean();
    if (!floor) return res.status(404).json({ error: 'Floor not found.' });
    res.json(await floorWithDepartments(floor));
}));

router.put('/:id', authenticateToken, authorizeRoles('admin'), asyncRoute(async (req, res) => {
    const floorNumber = Number(req.params.id);
    if (!Number.isInteger(floorNumber) || floorNumber < 0) {
        return res.status(400).json({ error: 'Floor ID must be a non-negative integer.' });
    }

    const floor = await Floor.findOne({ floorNumber });
    if (!floor) return res.status(404).json({ error: 'Floor not found.' });

    const body = req.body || {};
    const update = {};
    if (body.name !== undefined) {
        if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 80) {
            return res.status(400).json({ error: 'Floor name must be between 2 and 80 characters.' });
        }
        update.name = body.name.trim();
    }

    const coordinateCollections = ['liftLocations', 'staircaseLocations', 'entranceLocations', 'exitLocations', 'emergencyLocations'];
    for (const field of coordinateCollections) {
        if (body[field] === undefined) continue;
        if (!Array.isArray(body[field]) || body[field].length > 100) {
            return res.status(400).json({ error: `${field} must be an array of at most 100 locations.` });
        }
        for (const location of body[field]) {
            if (!Number.isFinite(location.x) || !Number.isFinite(location.y) || location.x < 0 || location.x > 100 || location.y < 0 || location.y > 100) {
                return res.status(400).json({ error: `${field} coordinates must be between 0 and 100.` });
            }
        }
        update[field] = body[field];
    }

    if (body.walkablePaths !== undefined) {
        if (!Array.isArray(body.walkablePaths) || body.walkablePaths.length > 2000) {
            return res.status(400).json({ error: 'walkablePaths must contain no more than 2000 paths.' });
        }
        for (const path of body.walkablePaths) {
            if (!Array.isArray(path.points) || path.points.length < 2) {
                return res.status(400).json({ error: 'Each walkable path must contain at least two points.' });
            }
            for (const [index, point] of path.points.entries()) {
                if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)
                    || point.some((coordinate) => coordinate < 0 || coordinate > 100)) {
                    return res.status(400).json({ error: 'Path coordinates must be valid points between 0 and 100.' });
                }
                if (index > 0) {
                    const previous = path.points[index - 1];
                    if (previous[0] !== point[0] && previous[1] !== point[1]) {
                        return res.status(400).json({ error: 'Walkable paths must use axis-aligned connected segments.' });
                    }
                }
            }
        }
        update.walkablePaths = body.walkablePaths;
    }

    if (body.mapInfo !== undefined) {
        if (!body.mapInfo || !Number.isFinite(body.mapInfo.width) || !Number.isFinite(body.mapInfo.height)
            || body.mapInfo.width <= 0 || body.mapInfo.height <= 0 || body.mapInfo.width > 1000 || body.mapInfo.height > 1000) {
            return res.status(400).json({ error: 'Map width and height must be between 1 and 1000.' });
        }
        update.mapInfo = body.mapInfo;
    }

    const updated = await Floor.findOneAndUpdate(
        { floorNumber },
        { $set: update },
        { new: true, runValidators: true }
    ).lean();
    await recordActivity({
        user: req.user,
        action: 'floor.updated',
        entityType: 'floor',
        entityId: floorNumber,
        description: `Updated ${updated.name} map`,
        metadata: { floorNumber }
    });

    res.json(await floorWithDepartments(updated));
}));

module.exports = router;
