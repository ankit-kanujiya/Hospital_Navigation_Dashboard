const express = require('express');
const mongoose = require('mongoose');

const Department = require('../models/Department');
const ActivityLog = require('../models/ActivityLog');
const Floor = require('../models/Floor');
const Navigation = require('../models/Navigation');
const Rating = require('../models/Rating');
const SearchLog = require('../models/SearchLog');
const User = require('../models/User');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { asyncRoute } = require('../utils/http');

const router = express.Router();

async function getDashboardStats() {
    const [departmentCount, activeDepartmentCount, floorCount, alwaysOpenCount, navigationCount, totalUsers, ratingStats] = await Promise.all([
        Department.countDocuments(),
        Department.countDocuments({ status: 'active' }),
        Floor.countDocuments(),
        Department.countDocuments({ status: 'active', isOpen24Hours: true }),
        Navigation.countDocuments(),
        User.countDocuments(),
        Rating.aggregate([
            { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }
        ])
    ]);

    return {
        departments: departmentCount,
        activeDepartments: activeDepartmentCount,
        floors: floorCount,
        open24Hours: alwaysOpenCount,
        savedNavigations: navigationCount,
        totalUsers,
        averageRating: ratingStats.length ? Math.round(ratingStats[0].average * 10) / 10 : 0,
        totalReviews: ratingStats.length ? ratingStats[0].count : 0
    };
}

router.get('/', asyncRoute(async (_req, res) => {
    res.json(await getDashboardStats());
}));

router.get('/admin', authenticateToken, authorizeRoles('admin'), asyncRoute(async (_req, res) => {
    const [stats, searchesToday, recentNavigation, totalUsers, recentActivities] = await Promise.all([
        getDashboardStats(),
        SearchLog.countDocuments({ createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }),
        Navigation.find().sort({ createdAt: -1 }).limit(10)
            .select('startLocationName destinationDepartmentName distance estimatedWalkingTime createdAt')
            .lean(),
        User.countDocuments(),
        ActivityLog.find().sort({ createdAt: -1 }).limit(12).lean()
    ]);

    res.json({
        ...stats,
        searchesToday,
        totalUsers,
        database: {
            connected: mongoose.connection.readyState === 1,
            name: mongoose.connection.readyState === 1 ? mongoose.connection.name : null
        },
        recentNavigation: recentNavigation.map(({ _id, ...navigation }) => ({
            id: String(_id),
            ...navigation
        })),
        recentActivities: recentActivities.map(({ _id, __v, ...activity }) => ({
            id: String(_id),
            ...activity
        }))
    });
}));

module.exports = router;
