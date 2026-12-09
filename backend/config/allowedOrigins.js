const { parseAppOrigins } = require("./env");

// Origins allowed by CORS and the CSRF origin check: only APP_ORIGIN.
// Read on each call so tests can change the environment; config/env.js
// has already rejected an invalid value at boot.
const getAllowedOrigins = () => parseAppOrigins(process.env) || [];

const isAllowedOrigin = (origin) => getAllowedOrigins().includes(origin);

module.exports = { getAllowedOrigins, isAllowedOrigin };
