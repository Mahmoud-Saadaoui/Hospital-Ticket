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

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many authentication attempts",
});

router.route("/register").post(authRateLimit, asyncHandler(authController.register));
router.route("/login").post(authRateLimit, asyncHandler(authController.login));
router.route("/csrf").get(issueCsrfToken);
router.route("/refresh").get(requireCsrf, asyncHandler(authController.refresh));
router.route("/logout").post(requireCsrf, authController.logout);
router
  .route("/password/change")
  .post(verifyJWT, asyncHandler(authController.changePassword));

module.exports = router;
