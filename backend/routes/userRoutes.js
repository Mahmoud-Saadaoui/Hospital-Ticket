const express = require("express");
const router = express.Router();
const userController = require("../controller/userController");
const verifyJWT = require("../middleware/verifyJWT");
const requireAdmin = require("../middleware/requireAdmin");
const requireRole = require("../middleware/requireRole");
const validateObjectId = require("../middleware/validateObjectId");
const photoUpload = require("../middleware/photoUpload");
const asyncHandler = require("../middleware/asyncHandler");
const validateImageFile = require("../middleware/validateImageFile");
const patientLinkController = require("../controller/patientLinkController");

router.use(verifyJWT);
router.route("/").get(requireAdmin, asyncHandler(userController.getAllUsers));
router
  .route("/staff")
  .post(requireAdmin, asyncHandler(userController.createStaff))
  .get(requireAdmin, asyncHandler(userController.getStaff));
router
  .route("/staff/:id")
  .patch(validateObjectId, requireAdmin, asyncHandler(userController.updateStaff));
router
  .route("/staff/:id/activate")
  .post(validateObjectId, requireAdmin, asyncHandler(userController.setStaffActive(true)));
router
  .route("/staff/:id/deactivate")
  .post(validateObjectId, requireAdmin, asyncHandler(userController.setStaffActive(false)));
router
  .route("/staff/:id/password")
  .post(validateObjectId, requireAdmin, asyncHandler(userController.setStaffPassword));
router
  .route("/patient-profiles")
  .get(
    requireRole("admin", "staff"),
    asyncHandler(userController.searchPatientProfilesController)
  )
  .post(
    requireRole("admin", "staff"),
    asyncHandler(userController.createPatientProfileController)
  );
router
  .route("/patient-profiles/check-duplicates")
  .post(
    requireRole("admin", "staff"),
    asyncHandler(userController.checkDuplicatesController)
  );
router
  .route("/patient-profiles/:id/link-user")
  .post(
    validateObjectId,
    requireRole("admin", "staff"),
    asyncHandler(patientLinkController.link)
  );
// router.use(validateObjectId);
router
  .route("/:id")
  .get(validateObjectId, requireAdmin, asyncHandler(userController.getUser));
router
  .route("/:id")
  .put(validateObjectId, asyncHandler(userController.updateUser));
router
  .route("/:id")
  .delete(
    validateObjectId,
    requireAdmin,
    asyncHandler(userController.deleteUser)
  );
router
  .route("/upload-user-image")
  .post(
    photoUpload.single("image"),
    validateImageFile,
    asyncHandler(userController.profilePhotoUpload)
  );

module.exports = router;
