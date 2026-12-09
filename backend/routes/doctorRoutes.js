const express = require("express");
const router = express.Router();
const doctorController = require("../controller/doctorController");
const verifyJWT = require("../middleware/verifyJWT");
const requireAdmin = require("../middleware/requireAdmin");
const requireRole = require("../middleware/requireRole");
const requireSpecialtyScope = require("../middleware/requireSpecialtyScope");
const Doctor = require("../models/Doctor");
const validateObjectId = require("../middleware/validateObjectId");
const photoUpload = require("../middleware/photoUpload");
const asyncHandler = require("../middleware/asyncHandler");
const validateImageFile = require("../middleware/validateImageFile");

router
  .route("/new")
  .post(verifyJWT, requireAdmin, asyncHandler(doctorController.createDoctor));
router
  .route("/doctors")
  .get(verifyJWT, requireAdmin, asyncHandler(doctorController.getAllDoctor));
router
  .route("/doctors/:id")
  .get(
    verifyJWT,
    requireAdmin,
    validateObjectId,
    asyncHandler(doctorController.getDoctorById)
  );
router
  .route("/doctors/:id/patients")
  .get(
    verifyJWT,
    requireRole("admin", "staff"),
    validateObjectId,
    requireSpecialtyScope(async (req) => {
      const doctor = await Doctor.findById(req.params.id).select("specialtyId");
      return doctor?.specialtyId;
    }),
    asyncHandler(doctorController.getDoctorPatients)
  );
router
  .route("/doctors/:id/")
  .put(
    verifyJWT,
    requireAdmin,
    validateObjectId,
    asyncHandler(doctorController.updateDoctor)
  );
router.post(
  "/doctors/:id/suspend",
  verifyJWT,
  requireAdmin,
  validateObjectId,
  asyncHandler(doctorController.suspendDoctor)
);
router.post(
  "/doctors/:id/reactivate",
  verifyJWT,
  requireAdmin,
  validateObjectId,
  asyncHandler(doctorController.reactivateDoctor)
);
router
  .route("/doctors/:id/")
  .delete(
    verifyJWT,
    requireAdmin,
    validateObjectId,
    asyncHandler(doctorController.deleteDoctor)
  );
router
  .route("/upload-doctor-image/:id")
  .post(
    verifyJWT,
    requireAdmin,
    validateObjectId,
    photoUpload.single("image"),
    validateImageFile,
    asyncHandler(doctorController.profilePhotoUpload)
  );

// T30: weekly schedule and absences (admin).
router
  .route("/:id/schedule")
  .get(verifyJWT, requireAdmin, validateObjectId, asyncHandler(doctorController.getDoctorSchedule))
  .put(verifyJWT, requireAdmin, validateObjectId, asyncHandler(doctorController.updateDoctorSchedule));
router
  .route("/:id/absences")
  .get(verifyJWT, requireAdmin, validateObjectId, asyncHandler(doctorController.listDoctorAbsences))
  .post(verifyJWT, requireAdmin, validateObjectId, asyncHandler(doctorController.createDoctorAbsence));
router.delete(
  "/:id/absences/:absenceId",
  verifyJWT,
  requireAdmin,
  validateObjectId,
  asyncHandler(doctorController.deleteDoctorAbsence)
);

// Public directory (safe projection). Declared last so "/:id" never shadows
// the static admin paths above.
router.get("/", asyncHandler(doctorController.listPublicDoctors));
// T32: free slots (no patient data), used by every booking path.
router.get("/:id/availability", validateObjectId, asyncHandler(doctorController.getDoctorAvailability));
router.get("/:id", validateObjectId, asyncHandler(doctorController.getPublicDoctor));

module.exports = router;
