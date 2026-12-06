// create server
require("dotenv").config();
const express = require("express");
const app = express();

const cors = require("cors");
const corsOption = require("./config/corsOption");
const cookieParser = require("cookie-parser");
const path = require("path");
const errorHandler = require("./middleware/errorHandler");
const requestLogger = require("./middleware/requestLogger");
const { fail, safeErrorMetadata } = require("./utils/apiError");

//connect DB
const mongoose = require("mongoose");
const connectDb = require("./config/dbconnect");
const PORT = process.env.PORT || 5000;

connectDb();

app.disable("x-powered-by");
app.use(requestLogger);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'"
  );
  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
  next();
});
app.use(cors(corsOption));
app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));

//Routes
app.get("/health", (req, res) => {
  res.send("Health check successful!");
});
app.use("/auth", require("./routes/authRoutes"));
app.use("/users", require("./routes/userRoutes"));
app.use("/doctor", require("./routes/doctorRoutes"));
app.use("/appointment", require("./routes/appointmentRoutes"));
app.use("/specialties", require("./routes/specialtyRoutes"));

app.use((req, res) => {
  fail(res, 404, "Route not found", "NOT_FOUND");
});
app.use(errorHandler);

//if connect done
mongoose.connection.once("open", () => {
  console.log("connection to database is done");
  // Heal databases created before the specialty mode was derived (L01).
  require("./services/specialtyService")
    .syncSpecialtyMode()
    .catch((err) => console.error("Specialty mode sync failed", safeErrorMetadata(err)));
  require("./jobs").startJobs();
  app.listen(PORT, () => {
    console.log(`server is running on port ${PORT}`);
  });
});

// if not
mongoose.connection.on("error", (err) => {
  console.error("Database connection error", safeErrorMetadata(err));
});
