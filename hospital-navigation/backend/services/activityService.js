const ActivityLog = require('../models/ActivityLog');

async function recordActivity({ user, action, entityType, entityId = '', description, metadata = {} }) {
    try {
        await ActivityLog.create({
            actorId: user ? user.id : null,
            actorName: user ? user.name : 'Visitor',
            action,
            entityType,
            entityId: String(entityId),
            description,
            metadata
        });
    } catch (error) {
        console.error('Could not write activity log:', error.message);
    }
}

module.exports = { recordActivity };
