const mongoose = require('mongoose');

const pointSchema = new mongoose.Schema(
    {
        x: { type: Number, required: true },
        y: { type: Number, required: true }
    },
    { _id: false }
);

const segmentSchema = new mongoose.Schema(
    {
        floor: { type: Number, required: true },
        points: { type: [pointSchema], required: true }
    },
    { _id: false }
);

const instructionSchema = new mongoose.Schema(
    {
        floor: { type: Number, required: true },
        text: { type: String, required: true }
    },
    { _id: false }
);

const navigationSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
        startLocationId: { type: Number, required: true },
        startLocationName: { type: String, required: true },
        destinationDepartmentId: { type: Number, required: true, index: true },
        destinationDepartmentName: { type: String, required: true },
        selectedFloor: { type: Number, required: true },
        segments: { type: [segmentSchema], default: [] },
        distance: { type: Number, required: true, min: 0 },
        estimatedWalkingTime: { type: Number, required: true, min: 1 },
        instructions: { type: [instructionSchema], default: [] },
        accessibilityOptions: {
            wheelchairAccessible: { type: Boolean, default: false },
            avoidStairs: { type: Boolean, default: true }
        }
    },
    { timestamps: true }
);

navigationSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Navigation', navigationSchema);
