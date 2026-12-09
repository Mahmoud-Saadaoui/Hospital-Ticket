const crypto = require("node:crypto");
const { fail } = require("./../utils/apiError");
const { isAllowedOrigin: isConfiguredOrigin } = require("../config/allowedOrigins");
const { isProduction } = require("../config/env");
const { AUTH_COOKIE_PATH } = require("../config/cookies");

const CSRF_COOKIE = "csrfToken";
const CSRF_HEADER = "x-csrf-token";

const isAllowedOrigin = (req) => {
  const origin = req.get("origin");
  const referer = req.get("referer");

  if (!origin && !referer) return false;
  if (origin && !isConfiguredOrigin(origin)) return false;
  if (referer) {
    try {
      if (!isConfiguredOrigin(new URL(referer).origin)) return false;
    } catch {
      return false;
    }
  }

  return true;
};

const createCsrfToken = () => crypto.randomBytes(32).toString("hex");

// Same-origin deployment: Lax is enough, and the token is only read by
// /auth endpoints. The client gets the value from the response body.
const csrfCookieOptions = () => ({
  httpOnly: false,
  secure: isProduction(),
  sameSite: "lax",
  path: AUTH_COOKIE_PATH,
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

const issueCsrfToken = (req, res) => {
  const token = req.cookies?.[CSRF_COOKIE] || createCsrfToken();
  res.cookie(CSRF_COOKIE, token, csrfCookieOptions());
  return res.json({
    status: "success",
    data: { csrfToken: token },
  });
};

const requireCsrf = (req, res, next) => {
  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get(CSRF_HEADER);

  if (
    !isAllowedOrigin(req) ||
    !cookieToken ||
    !headerToken ||
    cookieToken.length !== headerToken.length ||
    !crypto.timingSafeEqual(
      Buffer.from(cookieToken),
      Buffer.from(headerToken)
    )
  ) {
    return fail(res, 403, "CSRF validation failed", "CSRF_FAILED");
  }

  return next();
};

const clearCsrfCookie = (res) => {
  const { maxAge, ...options } = csrfCookieOptions();
  res.clearCookie(CSRF_COOKIE, options);
};

module.exports = {
  CSRF_COOKIE,
  CSRF_HEADER,
  clearCsrfCookie,
  createCsrfToken,
  csrfCookieOptions,
  issueCsrfToken,
  requireCsrf,
};
