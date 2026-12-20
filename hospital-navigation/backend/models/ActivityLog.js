const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
    {
        actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
        actorName: { type: String, trim: true, default: 'Visitor' },
        action: { type: String, required: true, trim: true, maxlength: 60 },
        entityType: { type: String, required: true, trim: true, maxlength: 40 },
        entityId: { type: String, default: '' },
        description: { type: String, required: true, trim: true, maxlength: 250 },
        metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
    },
    { timestamps: true }
);

activityLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
