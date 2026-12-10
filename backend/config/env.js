// Validated configuration (T16). Error messages name variables, never values.
const { LEVELS, logger: defaultLogger } = require("../utils/logger");

const DEV_APP_ORIGIN = "http://localhost:5173";
const MIN_PRODUCTION_SECRET_LENGTH = 32;

class EnvError extends Error {
  constructor(problems) {
    super(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "EnvError";
    this.problems = problems;
  }
}

const isProduction = (source = process.env) => source.NODE_ENV === "production";

const isBlank = (value) => value === undefined || String(value).trim() === "";

const parseOrigin = (raw) => {
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    // An origin has no path, query or fragment.
    if (url.origin !== raw.replace(/\/$/, "")) return null;
    return url.origin;
  } catch {
    return null;
  }
};

// APP_ORIGIN is a comma-separated list of origins. Outside production it
// defaults to the Vite dev server.
const parseAppOrigins = (source = process.env) => {
  if (isBlank(source.APP_ORIGIN)) {
    return isProduction(source) ? null : [DEV_APP_ORIGIN];
  }
  const parts = String(source.APP_ORIGIN)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const origins = parts.map(parseOrigin);
  if (origins.length === 0 || origins.some((origin) => origin === null)) return null;
  return origins;
};

const parseIntInRange = (value, min, max) => {
  if (!/^\d+$/.test(String(value).trim())) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
};

const parseBoolean = (value) => {
  const v = String(value).trim();
  if (v === "true") return true;
  if (v === "false") return false;
  return null;
};

// Optional groups must be configured completely or not at all.
const OPTIONAL_GROUPS = {
  cloudinary: ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"],
  email: ["EMAIL_HOST", "EMAIL_USER", "EMAIL_PASSWORD"],
};

const loadEnv = (source = process.env) => {
  const problems = [];
  const production = isProduction(source);

  for (const name of ["DATABASE_URI", "ACCESS_TOKEN_SECRET"]) {
    if (isBlank(source[name])) problems.push(`${name} is required`);
  }

  if (
    production &&
    !isBlank(source.ACCESS_TOKEN_SECRET) &&
    String(source.ACCESS_TOKEN_SECRET).length < MIN_PRODUCTION_SECRET_LENGTH
  ) {
    problems.push(
      `ACCESS_TOKEN_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production`
    );
  }

  const appOrigins = parseAppOrigins(source);
  if (!appOrigins) {
    problems.push(
      isBlank(source.APP_ORIGIN)
        ? "APP_ORIGIN is required in production"
        : "APP_ORIGIN must be a comma-separated list of http(s) origins without a path"
    );
  }

  let port = 5000;
  if (!isBlank(source.PORT)) {
    port = parseIntInRange(source.PORT, 1, 65535);
    if (port === null) problems.push("PORT must be an integer between 1 and 65535");
  }

  let trustProxy = 1;
  if (!isBlank(source.TRUST_PROXY)) {
    trustProxy = parseIntInRange(source.TRUST_PROXY, 0, 10);
    if (trustProxy === null) problems.push("TRUST_PROXY must be an integer between 0 and 10");
  }

  let runJobs = false;
  if (!isBlank(source.RUN_JOBS)) {
    runJobs = parseBoolean(source.RUN_JOBS);
    if (runJobs === null) problems.push("RUN_JOBS must be true or false");
  }

  if (!isBlank(source.LOG_LEVEL) && !Object.hasOwn(LEVELS, source.LOG_LEVEL)) {
    problems.push(`LOG_LEVEL must be one of ${Object.keys(LEVELS).join(", ")}`);
  }

  if (!isBlank(source.EMAIL_PORT) && parseIntInRange(source.EMAIL_PORT, 1, 65535) === null) {
    problems.push("EMAIL_PORT must be an integer between 1 and 65535");
  }
  if (!isBlank(source.EMAIL_SECURE) && parseBoolean(source.EMAIL_SECURE) === null) {
    problems.push("EMAIL_SECURE must be true or false");
  }

  for (const names of Object.values(OPTIONAL_GROUPS)) {
    const missing = names.filter((name) => isBlank(source[name]));
    if (missing.length > 0 && missing.length < names.length) {
      problems.push(`${missing.join(", ")} must be set together with ${names.filter((n) => !missing.includes(n)).join(", ")}`);
    }
  }

  if (problems.length > 0) throw new EnvError(problems);

  return Object.freeze({
    nodeEnv: source.NODE_ENV || "development",
    isProduction: production,
    port,
    trustProxy,
    runJobs,
    appOrigins: Object.freeze(appOrigins),
  });
};

// Entry point helper: print the problems (names only) and stop the process.
const loadEnvOrExit = ({ source = process.env, logger = defaultLogger, exit = process.exit } = {}) => {
  try {
    return loadEnv(source);
  } catch (error) {
    if (!(error instanceof EnvError)) throw error;
    logger.error(error.message);
    exit(1);
    return null;
  }
};

module.exports = {
  DEV_APP_ORIGIN,
  EnvError,
  isProduction,
  loadEnv,
  loadEnvOrExit,
  parseAppOrigins,
};
