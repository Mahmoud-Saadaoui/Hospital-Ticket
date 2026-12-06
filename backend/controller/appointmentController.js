const Appointment = require("../models/Appointment");
const mongoose = require("mongoose");
const {
  bookAppointment,
  BookingError,
} = require("../services/bookingService");
const httpStatusText = require("../utils/httpStatusText");
const {
  cancelAppointment,
  listAdminAppointments,
} = require("../services/appointmentService");

// Réponse d'erreur uniforme : title (lisible, logs) + code (stable, traduit par le frontend)
const fail = (res, status, title, code) =>
  res.status(status).json({
    status: httpStatusText.FAIL,
    data: { title, code },
  });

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
      barcodeData: req.barcodeData,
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
 *
 * @desc Get All appointment
 * @rout /appointment/
 * @method GET
 * @access private (Only admin)
 */

const getAllAppointment = async (req, res) => {
  // An empty list is a valid result (200 with []), not an error.
  const appointments = await listAdminAppointments();
  res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: {
      appointments,
    },
  });
};

/**
 *
 * @desc Get Patient appointment
 * @rout /appointment/:id
 * @method GET
 * @access private (Only admin)
 */

const getPatientAppointments = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return fail(res, 400, "Invalid id", "INVALID_ID");
  }
  if (!req.isAdmin && req.userId.toString() !== id.toString()) {
    return fail(res, 403, "Forbidden", "FORBIDDEN");
  }
  const appointmens = await Appointment.find({ patient: id })
    .populate("doctor", "fullName specialty")
    .select("appointmentDate barcode barcodeImage barcodeImages doctor");

  if (!appointmens.length) {
    return fail(
      res,
      404,
      "There are no appointments for this patient",
      "NO_APPOINTMENTS"
    );
  }

  res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: {
      appointments: appointmens,
    },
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

module.exports = {
  createAppointment,
  getPatientAppointments,
  getAllAppointment,
  cancelAppointments,
};
