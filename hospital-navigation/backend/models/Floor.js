const mongoose = require('mongoose');

const pointSchema = new mongoose.Schema(
    {
        name: { type: String, trim: true, default: '' },
        x: { type: Number, required: true },
        y: { type: Number, required: true }
    },
    { _id: false }
);

const floorSchema = new mongoose.Schema(
    {
        floorNumber: { type: Number, required: true, unique: true, min: 0 },
        name: { type: String, required: true, trim: true },
        departmentIds: { type: [Number], default: [] },
        liftLocations: { type: [pointSchema], default: [] },
        staircaseLocations: { type: [pointSchema], default: [] },
        entranceLocations: { type: [pointSchema], default: [] },
        exitLocations: { type: [pointSchema], default: [] },
        emergencyLocations: { type: [pointSchema], default: [] },
        walkablePaths: {
            type: [{
                name: { type: String, trim: true, required: true },
                type: { type: String, enum: ['corridor', 'department-connector', 'entrance'], default: 'corridor' },
                points: {
                    type: [[Number]],
                    required: true,
                    validate: {
                        validator: (points) => Array.isArray(points) && points.length >= 2 && points.every((point) => point.length === 2 && point.every(Number.isFinite)),
                        message: 'A walkable path must contain at least two valid coordinates.'
                    }
                },
                wheelchairAccessible: { type: Boolean, default: true }
            }],
            default: []
        },
        mapInfo: {
            width: { type: Number, default: 100 },
            height: { type: Number, default: 100 },
            corridor: { type: [Number], default: [44, 44, 12, 12] }
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model('Floor', floorSchema);
