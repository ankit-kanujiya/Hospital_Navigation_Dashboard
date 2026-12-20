const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');

const User = require('../models/User');
const { authenticateToken, optionalAuthentication } = require('../middleware/auth');
const { recordActivity } = require('../services/activityService');
const { asyncRoute } = require('../utils/http');

const router = express.Router();
const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{10,128}$/;
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Try again in 15 minutes.' }
});

function publicUser(user) {
    return { id: String(user._id), name: user.name, email: user.email, role: user.role };
}

function issueSession(user, res) {
    const token = jwt.sign(
        { email: user.email, role: user.role },
        process.env.JWT_SECRET,
        { subject: String(user._id), issuer: 'citycare-hospital', audience: 'citycare-users', expiresIn: '8h' }
    );
    res.cookie('hospitalToken', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 8 * 60 * 60 * 1000
    });
}

router.post('/register', authLimiter, asyncRoute(async (req, res) => {
    const { name, email, password } = req.body || {};
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
        return res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (typeof password !== 'string' || !passwordPattern.test(password)) {
        return res.status(400).json({ error: 'Password must be 10–128 characters and include uppercase, lowercase, a number, and a symbol.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (await User.exists({ email: normalizedEmail })) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const user = await User.create({
        name: name.trim(),
        email: normalizedEmail,
        passwordHash: await bcrypt.hash(password, 12),
        role: 'user'
    });
    issueSession(user, res);
    await recordActivity({
        user,
        action: 'user.registered',
        entityType: 'user',
        entityId: user._id,
        description: 'Registered a visitor account'
    });
    res.status(201).json({ user: publicUser(user) });
}));

router.post('/login', authLimiter, asyncRoute(async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
    if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
        return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    issueSession(user, res);
    await recordActivity({
        user,
        action: 'user.logged_in',
        entityType: 'user',
        entityId: user._id,
        description: 'Signed in'
    });
    res.json({ user: publicUser(user) });
}));

router.get('/me', optionalAuthentication, (req, res) => {
    res.json({ user: req.user || null });
});

router.post('/logout', optionalAuthentication, asyncRoute(async (req, res) => {
    res.clearCookie('hospitalToken', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/'
    });
    if (req.user) {
        await recordActivity({
            user: req.user,
            action: 'user.logged_out',
            entityType: 'user',
            entityId: req.user.id,
            description: 'Signed out'
        });
    }
    res.status(204).end();
}));

module.exports = router;
