const { isProduction } = require("./env");

// The browser reaches the API under /api (reverse proxy in production, the
// Vite proxy in development), so auth cookies are scoped to /api/auth.
const AUTH_COOKIE_PATH = "/api/auth";
const REFRESH_COOKIE = "jwt";
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const refreshCookieClearOptions = () => ({
  httpOnly: true,
  secure: isProduction(),
  sameSite: "lax",
  path: AUTH_COOKIE_PATH,
});

const refreshCookieOptions = () => ({
  ...refreshCookieClearOptions(),
  maxAge: REFRESH_COOKIE_MAX_AGE,
});

module.exports = {
  AUTH_COOKIE_PATH,
  REFRESH_COOKIE,
  refreshCookieOptions,
  refreshCookieClearOptions,
};
