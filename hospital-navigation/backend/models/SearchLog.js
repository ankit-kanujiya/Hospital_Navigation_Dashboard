const mongoose = require('mongoose');

const searchLogSchema = new mongoose.Schema(
    {
        query: { type: String, required: true, trim: true, maxlength: 100 },
        results: { type: Number, default: 0 }
    },
    { timestamps: true }
);

module.exports = mongoose.model('SearchLog', searchLogSchema);