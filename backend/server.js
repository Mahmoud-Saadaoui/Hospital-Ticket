// Entry point: load .env, validate it, then start (T16).
require("dotenv").config();
const { loadEnvOrExit } = require("./config/env");

const config = loadEnvOrExit();

const mongoose = require("mongoose");
const connectDb = require("./config/dbconnect");
const { safeErrorMetadata } = require("./utils/apiError");
const { createApp } = require("./app");
const { logger } = require("./utils/logger");

const app = createApp({ trustProxy: config.trustProxy });

mongoose.connection.on("error", (err) => {
  logger.error("database connection error", { error: safeErrorMetadata(err) });
});

const start = async () => {
  try {
    await connectDb();
  } catch (err) {
    logger.error("database connection failed", { error: safeErrorMetadata(err) });
    process.exit(1);
  }
  logger.info("database connected");
  // Indexes come from `npm run migrate` (T48); production refuses to start without them.
  try {
    const ready = await require("./migrations/runner").checkPendingAtStart({
      connection: mongoose.connection,
      production: config.nodeEnv === "production",
      logger,
    });
    if (!ready) process.exit(1);
  } catch (err) {
    logger.error("migration check failed", { error: safeErrorMetadata(err) });
    process.exit(1);
  }
  // Heal databases created before the specialty mode was derived (L01).
  require("./services/specialtyService")
    .syncSpecialtyMode()
    .catch((err) => logger.error("specialty mode sync failed", { error: safeErrorMetadata(err) }));
  try {
    const timezone = await require("./services/clinicConfigService").getClinicTimezone();
    require("./jobs").startJobs({ timezone });
  } catch (err) {
    logger.error("background jobs not started", { error: safeErrorMetadata(err) });
  }
  app.listen(config.port, () => {
    logger.info("server listening", { port: config.port });
  });
};

start();
