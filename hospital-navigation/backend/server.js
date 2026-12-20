require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const mongoose = require('mongoose');

const connectDatabase = require('./config/db');
const seedDatabase = require('./seed');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const dashboardRoutes = require('./routes/dashboard');
const departmentRoutes = require('./routes/departments');
const floorRoutes = require('./routes/floors');
const Floor = require('./models/Floor');
const navigationRoutes = require('./routes/navigation');
const ratingRoutes = require('./routes/ratings');
const { asyncRoute } = require('./utils/http');

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const FRONTEND_DIST = path.join(__dirname, '../frontend/dist');
const allowedOrigins = (process.env.CLIENT_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters.');
}

app.disable('x-powered-by');
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com'],
            imgSrc: ["'self'", 'data:'],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            formAction: ["'self'"]
        }
    }
}));
app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
    },
    credentials: true
}));
app.use(express.json({ limit: '20kb', strict: true }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
        ok: connected,
        database: connected ? 'connected' : 'disconnected'
    });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/floors', floorRoutes);
app.use('/api/navigation', navigationRoutes);
app.use('/api/ratings', ratingRoutes);
app.use('/api/feedback', ratingRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/lifts', asyncRoute(async (_req, res) => {
    const floors = await Floor.find().sort({ floorNumber: 1 }).select('floorNumber liftLocations').lean();
    res.json(floors.flatMap((floor) => floor.liftLocations.map((lift) => ({
        ...lift,
        floor: floor.floorNumber
    }))));
}));

app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
app.use(express.static(FRONTEND_DIST, { index: false, maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));
app.get('*', (_req, res, next) => {
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'), (error) => {
        if (error) next(error);
    });
});

app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status
        || (error.name === 'ValidationError' || error.name === 'CastError' || error instanceof SyntaxError ? 400 : 500);

    if (error.code === 11000) {
        return res.status(409).json({ error: 'A record with the same unique value already exists.' });
    }

    if (status >= 500) console.error('Request failed:', error);
    const message = status >= 500 && process.env.NODE_ENV === 'production'
        ? 'An unexpected server error occurred.'
        : error.message || 'An unexpected server error occurred.';
    res.status(status).json({ error: message });
});

async function startServer() {
    await connectDatabase(process.env.MONGO_URI);
    console.log(`MongoDB connected: ${mongoose.connection.name}`);
    await seedDatabase();

    return new Promise((resolve, reject) => {
        const server = app.listen(PORT, () => {
            console.log(`CityCare Hospital API running at http://localhost:${PORT}`);
            resolve(server);
        });
        server.once('error', reject);
    });
}

if (require.main === module) {
    startServer().catch((error) => {
        console.error('Unable to start hospital navigation server:', error.message);
        process.exit(1);
    });
}

module.exports = { app, startServer };
