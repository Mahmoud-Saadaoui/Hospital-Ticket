const { isAllowedOrigin } = require("./allowedOrigins");

const corsOption = {
  origin: (origin, callback) => {
    // No Origin header: same-origin requests and non-browser clients.
    // A foreign origin gets no CORS headers, so the browser blocks it.
    callback(null, !origin || isAllowedOrigin(origin));
  },
  credentials: true,
  // Lets the client show the request id in support reports (T47).
  exposedHeaders: ["X-Request-Id"],
  optionsSuccessStatus: 200,
};

module.exports = corsOption;
