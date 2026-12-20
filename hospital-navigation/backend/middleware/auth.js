const jwt = require('jsonwebtoken');
const User = require('../models/User');

function getToken(req) {
    if (req.cookies && req.cookies.hospitalToken) return req.cookies.hospitalToken;
    const authorization = req.get('authorization') || '';
    return authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
}

function clearSessionCookie(res) {
    res.clearCookie('hospitalToken', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/'
    });
}

function resolveAuthentication(req, res, next, required) {
    const token = getToken(req);
    if (!token) {
        if (required) return res.status(401).json({ error: 'Authentication is required.' });
        return next();
    }

    let payload;
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET, {
            issuer: 'citycare-hospital',
            audience: 'citycare-users'
        });
    } catch (error) {
        if (!required) {
            clearSessionCookie(res);
            return next();
        }
        const message = error.name === 'TokenExpiredError' ? 'Your session has expired.' : 'Invalid authentication token.';
        return res.status(401).json({ error: message });
    }

    User.findById(payload.sub)
        .select('name email role isActive')
        .lean()
        .then((user) => {
            if (!user || !user.isActive) {
                if (!required) {
                    clearSessionCookie(res);
                    return next();
                }
                return res.status(401).json({ error: 'This account is unavailable.' });
            }
            req.user = { id: String(user._id), name: user.name, email: user.email, role: user.role };
            next();
        })
        .catch(next);
}

function authenticateToken(req, res, next) {
    resolveAuthentication(req, res, next, true);
}

function optionalAuthentication(req, res, next) {
    resolveAuthentication(req, res, next, false);
}

function authorizeRoles(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'You do not have permission to perform this action.' });
        }
        next();
    };
}

module.exports = { authenticateToken, optionalAuthentication, authorizeRoles };
