const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema(
    {
        id: { type: Number, required: true, unique: true, min: 1 },
        name: { type: String, required: true, trim: true, maxlength: 100 },
        category: { type: String, required: true, trim: true, maxlength: 60 },
        floor: { type: Number, required: true, min: 0 },
        wing: { type: String, required: true, trim: true, maxlength: 20 },
        room: { type: String, trim: true, maxlength: 30, default: '' },
        x: { type: Number, required: true, min: 0, max: 100 },
        y: { type: Number, required: true, min: 0, max: 100 },
        phone: { type: String, trim: true, maxlength: 40, default: '' },
        email: {
            type: String,
            trim: true,
            lowercase: true,
            maxlength: 254,
            match: [/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Email address is invalid.'],
            default: ''
        },
        hours: { type: String, trim: true, maxlength: 100, default: '' },
        isOpen24Hours: { type: Boolean, default: false },
        status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
        description: { type: String, trim: true, maxlength: 500, default: '' }
    },
    { timestamps: true }
);

departmentSchema.index({ floor: 1, name: 1 });
departmentSchema.index({ floor: 1, wing: 1 });
departmentSchema.index(
    { floor: 1, room: 1 },
    { unique: true, partialFilterExpression: { room: { $type: 'string', $gt: '' } } }
);

module.exports = mongoose.model('Department', departmentSchema);
