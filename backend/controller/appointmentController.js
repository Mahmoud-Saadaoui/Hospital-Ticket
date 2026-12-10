const {
  bookAppointment,
  BookingError,
} = require("../services/bookingService");
const httpStatusText = require("../utils/httpStatusText");
const {
  cancelAppointment,
  bulkCancelAppointments,
  listMyAppointments,
} = require("../services/appointmentService");

const { fail } = require("../utils/apiError");

/**
 *
 * @desc Create New appointment
 * @rout /appointment/new
 * @method POST
 * @access private (only loggin user)
 */

const createAppointment = async (req, res) => {
  const { doctorId, appointmentDate, patientProfileId } = req.body;
  try {
    const appointment = await bookAppointment({
      actor: { userId: req.userId, roles: req.roles || [], user: req.user },
      doctorId,
      appointmentDate,
      patientProfileId,
      locale: req.language || "fr",
    });
    return res.status(201).json({
      status: httpStatusText.SUCCESS,
      data: { appointment },
    });
  } catch (error) {
    if (error instanceof BookingError) {
      return fail(res, error.status, error.message, error.code);
    }
    console.error("Appointment creation failed:", error?.name, error?.code);
    return fail(
      res,
      500,
      "Unable to create appointment",
      "INTERNAL_SERVER_ERROR"
    );
  }
};

/**
 * @desc List the current user's appointments (by patient profile), split into upcoming and past
 * @rout GET /appointment/mine
 * @access private (patient)
 */

const getMyAppointments = async (req, res) => {
  const result = await listMyAppointments({ userId: req.userId });
  return res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: result,
  });
};

/**
 *
 * @desc Cancel appointment (owner before the cutoff, staff within scope, admin always)
 * @rout POST /appointment/:id/cancel  (DELETE /appointment/:id delegates here)
 * @method POST
 * @access private (admin, staff, patient)
 */

const CANCEL_ERROR_CODES = new Set([
  "VALIDATION_ERROR",
  "APPOINTMENT_NOT_FOUND",
  "CANNOT_CANCEL_APPOINTMENT",
  "WRONG_DEPARTMENT",
  "CANCELLATION_CUTOFF_PASSED",
  "INVALID_STATUS_TRANSITION",
]);

const cancelAppointments = async (req, res) => {
  try {
    const appointment = await cancelAppointment({
      appointmentId: req.params.id,
      actor: { userId: req.userId, roles: req.roles || [], user: req.user },
      reason: req.body?.reason,
      locale: req.language,
    });
    return res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: { appointment },
    });
  } catch (error) {
    if (CANCEL_ERROR_CODES.has(error.code)) {
      return fail(res, error.status, error.message, error.code);
    }
    console.error("Appointment cancellation failed:", error?.name, error?.code);
    return fail(res, 500, "Unable to cancel appointment", "INTERNAL_SERVER_ERROR");
  }
};

/**
 * @desc Cancel several schedule-conflict appointments; each item succeeds or
 * fails on its own and is reported in `results`.
 * @rout POST /appointment/bulk-cancel { ids, reason }
 * @access private (admin; staff within their specialty scope)
 */
const bulkCancel = async (req, res) => {
  try {
    const result = await bulkCancelAppointments({
      ids: req.body?.ids,
      actor: { userId: req.userId, roles: req.roles || [], user: req.user },
      reason: req.body?.reason,
    });
    return res.status(200).json({ status: httpStatusText.SUCCESS, data: result });
  } catch (error) {
    if (error.code === "VALIDATION_ERROR") {
      return fail(res, 400, error.message, error.code);
    }
    console.error("Bulk cancellation failed:", error?.name, error?.code);
    return fail(res, 500, "Unable to cancel appointments", "INTERNAL_SERVER_ERROR");
  }
};

module.exports = {
  createAppointment,
  bulkCancel,
  getMyAppointments,
  cancelAppointments,
};
