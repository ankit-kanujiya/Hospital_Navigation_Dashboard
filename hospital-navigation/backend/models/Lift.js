const mongoose = require('mongoose');

const liftSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        floor: { type: Number, required: true, unique: true, min: 0 },
        x: { type: Number, required: true },
        y: { type: Number, required: true }
    },
    { timestamps: true }
);

module.exports = mongoose.model('Lift', liftSchema);
