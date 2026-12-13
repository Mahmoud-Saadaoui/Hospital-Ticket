const express = require("express");
const router = express.Router();
const authController = require("../controller/authcontroller");
const asyncHandler = require("../middleware/asyncHandler");
const verifyJWT = require("../middleware/verifyJWT");
const rateLimit = require("../middleware/rateLimit");
const {
  issueCsrfToken,
  requireCsrf,
} = require("../middleware/csrfProtection");

const { clientIp } = rateLimit;
const WINDOW_MS = 15 * 60 * 1000;
const MESSAGE = "Too many authentication attempts";

const registerRateLimit = rateLimit({ windowMs: WINDOW_MS, max: 10, message: MESSAGE });
// Login: a tight limit per IP + identifier (guessing one account) and a looser
// one per IP (spraying many accounts from one address).
const loginIpRateLimit = rateLimit({ windowMs: WINDOW_MS, max: 50, message: MESSAGE });
const loginIdentifierRateLimit = rateLimit({
  windowMs: WINDOW_MS,
  max: 10,
  message: MESSAGE,
  keyGenerator: (req) =>
    `${clientIp(req)}|${authController.loginIdentifier(req.body) ?? ""}`,
});

router.route("/register").post(registerRateLimit, asyncHandler(authController.register));
router
  .route("/login")
  .post(loginIpRateLimit, loginIdentifierRateLimit, asyncHandler(authController.login));
const emailVerifyRateLimit = rateLimit({ windowMs: WINDOW_MS, max: 20, message: MESSAGE });
const emailResendRateLimit = rateLimit({ windowMs: WINDOW_MS, max: 10, message: MESSAGE });
router
  .route("/email/verify")
  .post(emailVerifyRateLimit, asyncHandler(authController.verifyEmail));
router
  .route("/email/resend")
  .post(emailResendRateLimit, asyncHandler(authController.resendEmailVerification));
const passwordForgotRateLimit = rateLimit({ windowMs: WINDOW_MS, max: 10, message: MESSAGE });
const passwordResetRateLimit = rateLimit({ windowMs: WINDOW_MS, max: 20, message: MESSAGE });
router
  .route("/password/forgot")
  .post(passwordForgotRateLimit, asyncHandler(authController.forgotPassword));
router
  .route("/password/reset")
  .post(passwordResetRateLimit, asyncHandler(authController.resetPassword));
const inviteAcceptRateLimit = rateLimit({ windowMs: WINDOW_MS, max: 20, message: MESSAGE });
router
  .route("/invite/accept")
  .post(inviteAcceptRateLimit, asyncHandler(authController.acceptInvite));
const googleRateLimit = rateLimit({ windowMs: WINDOW_MS, max: 20, message: MESSAGE });
router.route("/google").post(googleRateLimit, asyncHandler(authController.googleLogin));
router.route("/csrf").get(issueCsrfToken);
router.route("/refresh").get(requireCsrf, asyncHandler(authController.refresh));
router.route("/logout").post(requireCsrf, authController.logout);
router
  .route("/password/change")
  .post(verifyJWT, asyncHandler(authController.changePassword));

module.exports = router;
