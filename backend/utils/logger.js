// Structured logging (T47): one JSON object per line, no dependency.
// Never log secrets or contact data: sensitive keys and values that look like
// an email address or a JWT are redacted, and errors keep only name/code/status.
const { AsyncLocalStorage } = require("node:async_hooks");

const LEVELS = Object.freeze({ debug: 10, info: 20, warn: 30, error: 40, silent: 100 });
const REDACTED = "[REDACTED]";
const MAX_DEPTH = 4;
const MAX_STRING = 500;

const SENSITIVE_KEY = /pass(word)?|token|secret|authorization|cookie|email|phone|credential|otp/i;
const EMAIL_VALUE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const JWT_VALUE = /eyJ[\w-]+\.[\w-]+\.[\w-]+/;

const requestContext = new AsyncLocalStorage();

const defaultLevel = () => {
  const fromEnv = process.env.LOG_LEVEL;
  if (fromEnv && Object.hasOwn(LEVELS, fromEnv)) return fromEnv;
  return process.env.NODE_ENV === "test" ? "silent" : "info";
};

const defaultSink = (line, level) => {
  const stream = LEVELS[level] >= LEVELS.warn ? process.stderr : process.stdout;
  stream.write(`${line}\n`);
};

let settings = { level: null, sink: defaultSink };

// Tests use this to capture lines; it returns a function that restores the
// previous settings.
const configureLogger = ({ level, sink } = {}) => {
  const previous = settings;
  settings = {
    level: level === undefined ? previous.level : level,
    sink: sink === undefined ? previous.sink : sink,
  };
  return () => {
    settings = previous;
  };
};

const sanitizeString = (value) => {
  if (EMAIL_VALUE.test(value) || JWT_VALUE.test(value)) return REDACTED;
  return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
};

const sanitize = (value, depth = 0) => {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "string") return sanitizeString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "bigint") return String(value);
  if (value instanceof Error) {
    return {
      name: value.name || "Error",
      code: value.code ?? null,
      status: value.statusCode ?? value.status ?? null,
    };
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "object") return undefined;
  if (depth >= MAX_DEPTH) return "[Truncated]";
  if (Array.isArray(value)) return value.map((item) => sanitize(item, depth + 1));
  if (typeof value.toHexString === "function") return value.toHexString();
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY.test(key) ? REDACTED : sanitize(item, depth + 1);
  }
  return out;
};

const write = (level, msg, fields) => {
  const threshold = LEVELS[settings.level ?? defaultLevel()] ?? LEVELS.info;
  if (LEVELS[level] < threshold) return;
  const context = requestContext.getStore();
  const extra = fields instanceof Error ? { error: fields } : fields;
  const entry = {
    time: new Date().toISOString(),
    level,
    msg: sanitizeString(String(msg)),
    ...(context?.reqId ? { reqId: context.reqId } : {}),
    ...(extra && typeof extra === "object" ? sanitize(extra) : {}),
  };
  try {
    settings.sink(JSON.stringify(entry), level, entry);
  } catch {
    // Logging must never break a request.
  }
};

const logger = Object.freeze({
  debug: (msg, fields) => write("debug", msg, fields),
  info: (msg, fields) => write("info", msg, fields),
  warn: (msg, fields) => write("warn", msg, fields),
  error: (msg, fields) => write("error", msg, fields),
});

// Every log line written inside `fn` (and its async continuations) carries
// the request id.
const runWithRequestContext = (context, fn) => requestContext.run(context, fn);

module.exports = {
  LEVELS,
  configureLogger,
  logger,
  runWithRequestContext,
  sanitize,
};
