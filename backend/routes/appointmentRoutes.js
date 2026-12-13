const express = require("express");
const router = express.Router();
const appointmentController = require("../controller/appointmentController");
const verifyJWT = require("../middleware/verifyJWT");
const requireAdmin = require("../middleware/requireAdmin");
const requireRole = require("../middleware/requireRole");
const validateObjectId = require("../middleware/validateObjectId");
const asyncHandler = require("../middleware/asyncHandler");
const scanController = require("../controller/scanController");
const printController = require("../controller/printController");
const ticketController = require("../controller/ticketController");
const walkInController = require("../controller/walkInController");
const completionController = require("../controller/completionController");
const workspaceController = require("../controller/workspaceController");
const publicTicketController = require("../controller/publicTicketController");
const rateLimit = require("../middleware/rateLimit");

// T55: the read-only ticket page behind the printed QR. Public, so it is
// registered before verifyJWT and rate limited per IP against token guessing.
const publicTicketRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: "Too many requests, please try again later",
});
router.get(
  "/public/:token",
  publicTicketRateLimit,
  asyncHandler(publicTicketController.getTicket)
);

router.use(verifyJWT);
router
  .route("/new")
  .post(
    requireRole("admin", "staff", "patient"),
    asyncHandler(appointmentController.createAppointment)
  );
router.get(
  "/mine",
  requireRole("patient"),
  asyncHandler(appointmentController.getMyAppointments)
);
router.get(
  "/workspace",
  requireRole("admin", "staff"),
  asyncHandler(workspaceController.getWorkspace)
);
router.get(
  "/workspace/overview",
  requireAdmin,
  asyncHandler(workspaceController.getOverview)
);
router.post(
  "/bulk-cancel",
  requireRole("admin", "staff"),
  asyncHandler(appointmentController.bulkCancel)
);
router.post(
  "/scan/resolve",
  requireRole("admin", "staff"),
  asyncHandler(scanController.resolve)
);
router.post(
  "/walk-ins",
  requireRole("admin", "staff"),
  asyncHandler(walkInController.createWalkIn)
);
router.post(
  "/:id/check-in",
  validateObjectId,
  requireRole("admin", "staff"),
  asyncHandler(scanController.checkIn)
);
router.post(
  "/:id/complete",
  validateObjectId,
  requireRole("admin", "staff"),
  asyncHandler(completionController.complete)
);
router.post(
  "/:id/cancel",
  validateObjectId,
  requireRole("admin", "staff", "patient"),
  asyncHandler(appointmentController.cancelAppointments)
);
router.post(
  "/:id/print",
  validateObjectId,
  requireRole("admin", "staff"),
  asyncHandler(printController.print)
);
router.post(
  "/:id/resend-ticket",
  validateObjectId,
  requireRole("admin", "staff", "patient"),
  asyncHandler(ticketController.resendTicket)
);
router.get(
  "/:id/ticket-image",
  validateObjectId,
  requireRole("admin", "staff", "patient"),
  asyncHandler(ticketController.getTicketImage)
);
router
  .route("/")
  .get(requireAdmin, asyncHandler(workspaceController.getAdminAppointments));
router
  .route("/:id")
  .delete(
    validateObjectId,
    requireRole("admin", "staff", "patient"),
    asyncHandler(appointmentController.cancelAppointments)
  );

module.exports = router;
