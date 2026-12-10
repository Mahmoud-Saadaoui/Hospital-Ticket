const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");
const corsOption = require("./config/corsOption");
const { isProduction } = require("./config/env");
const errorHandler = require("./middleware/errorHandler");
const requestLogger = require("./middleware/requestLogger");
const httpStatusText = require("./utils/httpStatusText");
const { fail } = require("./utils/apiError");
const { APP_VERSION } = require("./utils/version");

const READY_PING_TIMEOUT_MS = 2000;

const pingDatabase = async () => {
  if (mongoose.connection.readyState !== 1) return false;
  let timer;
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("ping timeout")), READY_PING_TIMEOUT_MS);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

const createApp = ({ trustProxy = 1, checkDatabase = pingDatabase } = {}) => {
  const app = express();

  app.disable("x-powered-by");
  // The reverse proxy sets X-Forwarded-*; trust that many hops (T16).
  app.set("trust proxy", trustProxy);
  app.use(requestLogger);
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    if (isProduction()) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });
  app.use(cors(corsOption));
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));

  // Liveness: the process answers, with the running version (T53).
  app.get("/health", (req, res) => {
    res.json({ status: httpStatusText.SUCCESS, data: { status: "ok", version: APP_VERSION } });
  });
  // Readiness: the database answers a ping.
  app.get("/health/ready", async (req, res) => {
    if (!(await checkDatabase())) {
      return fail(res, 503, "Service unavailable", "SERVICE_UNAVAILABLE");
    }
    return res.json({ status: httpStatusText.SUCCESS, data: { status: "ready" } });
  });

  app.use("/auth", require("./routes/authRoutes"));
  app.use("/users", require("./routes/userRoutes"));
  app.use("/doctor", require("./routes/doctorRoutes"));
  app.use("/appointment", require("./routes/appointmentRoutes"));
  app.use("/specialties", require("./routes/specialtyRoutes"));
  app.use("/clinic", require("./routes/clinicRoutes"));

  app.use((req, res) => {
    fail(res, 404, "Route not found", "NOT_FOUND");
  });
  app.use(errorHandler);

  return app;
};

module.exports = { createApp, pingDatabase };
