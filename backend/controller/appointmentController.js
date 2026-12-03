const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const User = require("../models/User");
const mongoose = require("mongoose");
const {
  sendAppointmentConfirmation,
} = require("../services/notifications/notificationService");
const {
  resolveBookingPatientProfile,
} = require("../services/patientProfileService");
const httpStatusText = require("../utils/httpStatusText");
const {
  getClinicDayBounds,
  getClinicDateKey,
  isValidClinicSlot,
} = require("../utils/timezone");
const { transitionAppointmentStatus } = require("../services/appointmentService");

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
  if (!mongoose.Types.ObjectId.isValid(doctorId)) {
    return fail(res, 400, "Invalid doctor id", "INVALID_DOCTOR_ID");
  }

  const appointmentTime = new Date(appointmentDate);
  if (Number.isNaN(appointmentTime.getTime())) {
    return fail(res, 400, "Invalid appointment date", "INVALID_APPOINTMENT_DATE");
  }

  if (appointmentTime.getTime() <= Date.now()) {
    return fail(res, 400, "Appointment date must be in the future", "APPOINTMENT_DATE_IN_PAST");
  }

  if (!isValidClinicSlot(appointmentTime)) {
    return fail(
      res,
      400,
      "Appointments are only available every half hour from 8am to 4pm",
      "INVALID_APPOINTMENT_SLOT"
    );
  }

  const session = await mongoose.startSession();
  let newAppointment;

  try {
    session.startTransaction();

    const doctor = await Doctor.findById(doctorId).session(session);

    if (!doctor) {
      await safeAbort(session);
      return fail(res, 404, "doctor not found", "DOCTOR_NOT_FOUND");
    }

    if (doctor.status === "suspended") {
      await safeAbort(session);
      return fail(res, 400, "Doctor is suspended", "DOCTOR_SUSPENDED");
    }

    const patientProfile = await resolveBookingPatientProfile({
      actorUserId: req.userId,
      roles: req.roles || [],
      clientPatientProfileId: patientProfileId,
      session,
    });
    const patient = await User.findById(patientProfile.userId).session(session);
    if (!patient) {
      await safeAbort(session);
      return fail(res, 401, "Unauthorized", "UNAUTHORIZED");
    }
    const clinicDay = getClinicDayBounds(appointmentTime);
    const startOfDay = clinicDay.start;
    const endOfDay = clinicDay.end;

    const existingPatientAppointment = await Appointment.findOne({
      doctor: doctorId,
      patient: patientProfile.userId,
      appointmentDate: {
        $gte: startOfDay,
        $lt: endOfDay,
      },
    }).session(session);

    if (existingPatientAppointment) {
      await safeAbort(session);
      return fail(
        res,
        400,
        "Patient already have ticket",
        "PATIENT_ALREADY_HAS_TICKET"
      );
    }

    const dailyAppointments = await Appointment.countDocuments({
      doctor: doctorId,
      appointmentDate: {
        $gte: startOfDay,
        $lt: endOfDay,
      },
    }).session(session);

    const availableSlotsPerDay = 16;
    if (dailyAppointments >= availableSlotsPerDay) {
      await safeAbort(session);
      return fail(
        res,
        400,
        "All tickets for today are booked",
        "TICKETS_FULLY_BOOKED"
      );
    }

    newAppointment = await Appointment.create(
      [
        {
          barcode: req.barcodeData.barcodeText,
          barcodeToken: req.barcodeData.barcodeText,
      barcodeImage: req.barcodeData.barecodeImage,
      barcodeImages: req.barcodeData.barcodeImages,
          barcodeImages: req.barcodeData.barcodeImages,
          doctor: doctorId,
          doctorId,
          patient: patientProfile.userId,
          patientProfileId: patientProfile._id,
          appointmentDateUtc: appointmentTime,
          clinicLocalDateKey: getClinicDateKey(appointmentTime),
          specialtyId: doctor.specialtyId,
          bookedByUserId: req.userId,
          status: "booked",
          occupiesSlot: true,
          confirmationState: "normal",
          source: "online",
          appointmentDate: appointmentTime,
        },
      ],
      { session }
    ).then(([appointment]) => appointment);

    await session.commitTransaction();

    await sendAppointmentConfirmation({
      to: patient.email,
      recipientUserId: patient._id,
      appointmentId: newAppointment._id,
      barcodeText: newAppointment.barcodeToken || newAppointment.barcode,
      barcodeImage: newAppointment.barcodeImage,
      barcodeImages: newAppointment.barcodeImages,
      appointmentDate: newAppointment.appointmentDate,
      locale: req.language || "fr",
    });

    return res.status(201).json({
      status: httpStatusText.SUCCESS,
      data: {
        appointment: newAppointment,
      },
    });
  } catch (error) {
    await safeAbort(session);
    if (error.code === "PATIENT_NOT_FOUND") {
      return fail(res, 404, error.message, error.code);
    }
    if (error?.code === 11000) {
      return fail(res, 409, "Appointment is booked", "APPOINTMENT_BOOKED");
    }
    console.error("Appointment creation failed:", error);
    return fail(
      res,
      500,
      "Unable to create appointment",
      "INTERNAL_SERVER_ERROR"
    );
  } finally {
    await session.endSession();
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
  const appointments = await Appointment.find()
    .populate("doctor", "fullName specialty")
    .select("appointmentDate barcode doctor");
  if (!appointments.length) {
    return fail(res, 404, "There are no appointments", "NO_APPOINTMENTS");
  }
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
    .select("appointmentDate barcode doctor");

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
