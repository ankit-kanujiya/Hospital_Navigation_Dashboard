const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema(
    {
        name: { type: String, trim: true, maxlength: 80, default: 'Anonymous' },
        departmentId: { type: Number, required: true },
        departmentName: { type: String, required: true },
        rating: { type: Number, required: true, min: 1, max: 5 },
        message: { type: String, trim: true, maxlength: 500, default: '' }
    },
    { timestamps: true }
);

module.exports = mongoose.model('Feedback', feedbackSchema);