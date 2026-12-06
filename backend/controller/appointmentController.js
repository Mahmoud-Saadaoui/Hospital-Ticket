const Appointment = require("../models/Appointment");
const mongoose = require("mongoose");
const {
  bookAppointment,
  BookingError,
} = require("../services/bookingService");
const httpStatusText = require("../utils/httpStatusText");
const {
  transitionAppointmentStatus,
  listAdminAppointments,
} = require("../services/appointmentService");

// Réponse d'erreur uniforme : title (lisible, logs) + code (stable, traduit par le frontend)
const fail = (res, status, title, code) =>
  res.status(status).json({
    status: httpStatusText.FAIL,
    data: { title, code },
  });

// Annule la transaction seulement si elle est encore active
// (évite une 2e erreur si le commit a déjà eu lieu)
const safeAbort = async (session) => {
  if (session.inTransaction()) {
    await session.abortTransaction();
  }
};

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
 * @desc Cancel appointment
 * @rout /appointment/:id
 * @method DELETE
 * @access private (Only admin)
 */

const cancelAppointments = async (req, res) => {
  const appointmenId = req.params.id;
  const patientid = req.userId;

  if (!mongoose.Types.ObjectId.isValid(appointmenId)) {
    return fail(res, 400, "Invalid id", "INVALID_ID");
  }

  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const appointment = await Appointment.findById(appointmenId).session(
      session
    );
    if (!appointment) {
      await safeAbort(session);
      return fail(res, 404, "Appointment not found", "APPOINTMENT_NOT_FOUND");
    }

    const isOwner =
      appointment.patient &&
      appointment.patient.toString() === patientid.toString();

    if (!req.isAdmin && !isOwner) {
      await safeAbort(session);
      return fail(
        res,
        403,
        "You cannot cancel this appointment",
        "CANNOT_CANCEL_APPOINTMENT"
      );
    }

    await session.commitTransaction();
    const cancelled = await transitionAppointmentStatus({
      appointmentId: appointmenId,
      toStatus: "cancelled",
      actorUserId: req.userId,
      reason: req.body?.reason || "Cancelled by user",
      source: "api",
    });
    return res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: { appointment: cancelled },
    });
  } catch (error) {
    await safeAbort(session);
    console.error("Appointment cancellation failed:", error);
    return fail(
      res,
      500,
      "Unable to cancel appointment",
      "INTERNAL_SERVER_ERROR"
    );
  } finally {
    await session.endSession();
  }
};

module.exports = {
  createAppointment,
  getPatientAppointments,
  getAllAppointment,
  cancelAppointments,
};
