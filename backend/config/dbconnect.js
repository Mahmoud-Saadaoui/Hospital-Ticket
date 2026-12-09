const mongoose = require("mongoose");

// Rejects when the first connection fails; server.js then exits (T16).
const connectDb = () => mongoose.connect(process.env.DATABASE_URI);

module.exports = connectDb;
