const mongoose = require("mongoose");

// In production, indexes are built by `npm run migrate` (T48), not by Mongoose
// when the models load. Development keeps autoIndex for convenience.
const connectOptions = (source = process.env) => ({
  autoIndex: source.NODE_ENV !== "production",
});

// Rejects when the first connection fails; server.js then exits (T16).
const connectDb = () => mongoose.connect(process.env.DATABASE_URI, connectOptions());

module.exports = connectDb;
module.exports.connectOptions = connectOptions;
