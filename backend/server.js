// Entry point: load .env, validate it, then start (T16).
require("dotenv").config();
const { loadEnvOrExit } = require("./config/env");

const config = loadEnvOrExit();

const mongoose = require("mongoose");
const connectDb = require("./config/dbconnect");
const { safeErrorMetadata } = require("./utils/apiError");
const { createApp } = require("./app");

const app = createApp({ trustProxy: config.trustProxy });

mongoose.connection.on("error", (err) => {
  console.error("Database connection error", safeErrorMetadata(err));
});

const start = async () => {
  try {
    await connectDb();
  } catch (err) {
    console.error("Database connection failed", safeErrorMetadata(err));
    process.exit(1);
  }
  console.log("connection to database is done");
  // Heal databases created before the specialty mode was derived (L01).
  require("./services/specialtyService")
    .syncSpecialtyMode()
    .catch((err) => console.error("Specialty mode sync failed", safeErrorMetadata(err)));
  try {
    const timezone = await require("./services/clinicConfigService").getClinicTimezone();
    require("./jobs").startJobs({ timezone });
  } catch (err) {
    console.error("Background jobs not started", safeErrorMetadata(err));
  }
  app.listen(config.port, () => {
    console.log(`server is running on port ${config.port}`);
  });
};

start();
