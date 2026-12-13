const express = require("express");
const router = express.Router();
const userController = require("../controller/userController");
const verifyJWT = require("../middleware/verifyJWT");
const requireAdmin = require("../middleware/requireAdmin");
const requireRole = require("../middleware/requireRole");
const validateObjectId = require("../middleware/validateObjectId");
const asyncHandler = require("../middleware/asyncHandler");

router.use(verifyJWT);
router.route("/").get(requireAdmin, asyncHandler(userController.getAllUsers));
router
  .route("/me")
  .get(asyncHandler(userController.getMe))
  .patch(asyncHandler(userController.updateMe))
  .delete(requireRole("patient"), asyncHandler(userController.deleteMe));
router.get("/me/export", requireRole("patient"), asyncHandler(userController.exportMe));
router.post("/me/consent", asyncHandler(userController.acceptConsent));
router.get(
  "/me/claimable-profiles",
  requireRole("patient"),
  asyncHandler(userController.getClaimableProfiles)
);
router.post(
  "/me/claimable-profiles/:id/decline",
  validateObjectId,
  requireRole("patient"),
  asyncHandler(userController.declineClaimableProfile)
);
router.post("/me/claim-walk-in", requireRole("patient"), asyncHandler(userController.claimWalkIn));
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
  .route("/admins")
  .get(requireAdmin, asyncHandler(userController.getAdmins))
  .post(requireAdmin, asyncHandler(userController.createAdmin));
router
  .route("/admins/:id")
  .patch(validateObjectId, requireAdmin, asyncHandler(userController.updateAdmin));
router
  .route("/admins/:id/activate")
  .post(validateObjectId, requireAdmin, asyncHandler(userController.setAdminActive(true)));
router
  .route("/admins/:id/deactivate")
  .post(validateObjectId, requireAdmin, asyncHandler(userController.setAdminActive(false)));
router
  .route("/admins/:id/demote")
  .post(validateObjectId, requireAdmin, asyncHandler(userController.demoteAdmin));
router
  .route("/admins/:id/password")
  .post(validateObjectId, requireAdmin, asyncHandler(userController.setAdminPassword));
router.get("/audit", requireAdmin, asyncHandler(userController.getAuditLog));
router.get(
  "/notifications/failed",
  requireAdmin,
  asyncHandler(userController.getFailedNotifications)
);
router.post(
  "/notifications/:id/resend",
  validateObjectId,
  requireAdmin,
  asyncHandler(userController.resendNotification)
);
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
router.post(
  "/patient-profiles/:id/anonymize",
  validateObjectId,
  requireAdmin,
  asyncHandler(userController.anonymizePatientProfile)
);
router
  .route("/:id")
  .get(validateObjectId, requireAdmin, asyncHandler(userController.getUser));
router
  .route("/:id")
  .delete(
    validateObjectId,
    requireAdmin,
    asyncHandler(userController.deleteUser)
  );

module.exports = router;
