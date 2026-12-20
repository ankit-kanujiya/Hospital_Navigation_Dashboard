const mongoose = require('mongoose');

async function connectDatabase(uri) {
    if (!uri) throw new Error('MONGO_URI is required.');

    await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 10000,
        autoIndex: true
    });

    mongoose.connection.on('error', (error) => {
        console.error('MongoDB connection error:', error.message);
    });
    mongoose.connection.on('disconnected', () => {
        console.error('MongoDB connection lost.');
    });

    return mongoose.connection;
}

module.exports = connectDatabase;
