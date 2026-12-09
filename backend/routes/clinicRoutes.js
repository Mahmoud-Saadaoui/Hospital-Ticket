const express = require("express");
const asyncHandler = require("../middleware/asyncHandler");
const verifyJWT = require("../middleware/verifyJWT");
const requireAdmin = require("../middleware/requireAdmin");
const photoUpload = require("../middleware/photoUpload");
const validateImageFile = require("../middleware/validateImageFile");
const controller = require("../controller/clinicController");

const router = express.Router();
router.get("/public", asyncHandler(controller.getPublic));

router
  .route("/settings")
  .get(verifyJWT, requireAdmin, asyncHandler(controller.getSettings))
  .patch(verifyJWT, requireAdmin, asyncHandler(controller.updateSettings));

// photoUpload: image MIME types only, 1 MB limit; validateImageFile checks the
// bytes (PNG, JPEG, GIF, WebP), so an SVG or a renamed file is refused.
router.post(
  "/logo",
  verifyJWT,
  requireAdmin,
  photoUpload.single("logo"),
  validateImageFile,
  asyncHandler(controller.uploadLogo)
);

module.exports = router;
