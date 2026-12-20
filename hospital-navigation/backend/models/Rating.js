const mongoose = require('mongoose');

const ratingSchema = new mongoose.Schema(
    {
        departmentId: { type: Number, required: true, index: true },
        departmentName: { type: String, required: true, trim: true },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        reviewerName: { type: String, trim: true, maxlength: 80, default: 'Visitor' },
        rating: { type: Number, required: true, min: 1, max: 10, validate: Number.isInteger },
        review: { type: String, trim: true, maxlength: 1000, default: '' }
    },
    { timestamps: true }
);

ratingSchema.index({ departmentId: 1, createdAt: -1 });
ratingSchema.index(
    { departmentId: 1, userId: 1 },
    { unique: true, partialFilterExpression: { userId: { $type: 'objectId' } } }
);

module.exports = mongoose.model('Rating', ratingSchema);
