const { fail } = require("../utils/apiError");

const clientIp = (req) => req.ip || req.socket?.remoteAddress || "unknown";

// Each limiter has its own buckets, so register and login no longer share a
// counter. `keyGenerator` lets a route key on more than the IP.
const rateLimit = ({
  windowMs = 15 * 60 * 1000,
  max = 10,
  message = "Too many requests",
  keyGenerator = clientIp,
} = {}) => {
  const buckets = new Map();

  return (req, res, next) => {
    const key = keyGenerator(req);
    const now = Date.now();
    const current = buckets.get(key);

    if (!current || now - current.startedAt >= windowMs) {
      if (buckets.size > 10000) {
        for (const [oldKey, bucket] of buckets) {
          if (now - bucket.startedAt >= windowMs) buckets.delete(oldKey);
        }
      }
      buckets.set(key, { startedAt: now, count: 1 });
      return next();
    }

    current.count += 1;
    if (current.count > max) {
      return fail(res, 429, message, "RATE_LIMITED");
    }

    return next();
  };
};

module.exports = rateLimit;
module.exports.clientIp = clientIp;
