const mongoose = require("mongoose");
const { safeErrorMetadata } = require("../utils/apiError");

const connectDb = async () => {
  try {
    await mongoose.connect(process.env.DATABASE_URI);
  } catch (err) {
    console.error("Database connection failed", safeErrorMetadata(err));
  }
};

module.exports = connectDb;
