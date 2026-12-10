// One structured line per request (T47): {reqId, method, route, status, ms}.
// `route` is the matched pattern (e.g. /appointment/:id/cancel), never the raw
// path, so ids and tokens in URLs are not logged.
const { randomUUID } = require("node:crypto");
const { logger, runWithRequestContext } = require("../utils/logger");

const REQUEST_ID_HEADER = "X-Request-Id";
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

const resolveRequestId = (incoming) =>
  typeof incoming === "string" && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();

// Express sets req.route when a route matches and restores req.baseUrl when a
// router exits (for example on next(err)), so capture the full pattern then.
const trackMatchedRoute = (req) => {
  let matched = null;
  Object.defineProperty(req, "route", {
    configurable: true,
    enumerable: true,
    get: () => matched?.route,
    set: (route) => {
      matched = { route, pattern: route?.path ? `${req.baseUrl}${route.path}` : null };
    },
  });
  return () => (typeof matched?.pattern === "string" ? matched.pattern : null);
};

const requestLogger = (req, res, next) => {
  const reqId = resolveRequestId(req.get(REQUEST_ID_HEADER));
  req.id = reqId;
  res.setHeader(REQUEST_ID_HEADER, reqId);
  const matchedRoute = trackMatchedRoute(req);
  const startedAt = process.hrtime.bigint();

  res.on("finish", () => {
    const ms = Math.round(Number(process.hrtime.bigint() - startedAt) / 1e5) / 10;
    const status = res.statusCode;
    const fields = { reqId, method: req.method, route: matchedRoute(), status, ms };
    if (status >= 500) logger.error("request", fields);
    else logger.info("request", fields);
  });

  runWithRequestContext({ reqId }, next);
};

module.exports = requestLogger;
module.exports.REQUEST_ID_HEADER = REQUEST_ID_HEADER;
