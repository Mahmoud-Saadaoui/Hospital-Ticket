const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const {
  createPatientProfile,
} = require("../services/patientProfileService");
const { resolveUserScope } = require("../services/scopeService");
const { sendAppointmentConfirmation } = require("../services/notifications/notificationService");
const { getClinicDateKey, isValidClinicSlot } = require("../utils/timezone");
const httpStatusText = require("../utils/httpStatusText");

const fail = (res, status, title, code) =>
  res.status(status).json({ status: httpStatusText.FAIL, data: { title, code } });

const createWalkIn = async (req, res, next) => {
  const { firstName, lastName, phone, email, doctorId, date } = req.body;
  if (!firstName || !mongoose.Types.ObjectId.isValid(doctorId)) {
    return fail(res, 400, "Patient and doctor are required", "VALIDATION_ERROR");
  }
  const appointmentDate = new Date(date);
  if (Number.isNaN(appointmentDate.getTime()) || !isValidClinicSlot(appointmentDate)) {
    return fail(res, 400, "Invalid appointment slot", "INVALID_APPOINTMENT_SLOT");
  }

  const doctor = await Doctor.findById(doctorId);
  if (!doctor) return fail(res, 404, "Doctor not found", "DOCTOR_NOT_FOUND");
  if (doctor.status === "suspended") {
    return fail(res, 400, "Doctor is suspended", "DOCTOR_SUSPENDED");
  }
  if (!req.roles?.includes("admin")) {
    const scope = await resolveUserScope(req.user);
    if (!scope.canAccessSpecialty(doctor.specialtyId)) {
      return fail(res, 403, "Doctor is outside your scope", "DOCTOR_OUT_OF_SCOPE");
    }
  }

  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const profileResult = await createPatientProfile({
      firstName,
      lastName,
      phone,
      email,
      source: "walk_in",
      session,
    });
    const [appointment] = await Appointment.create([{
      barcode: req.barcodeData.barcodeText,
      barcodeToken: req.barcodeData.barcodeText,
      barcodeImage: req.barcodeData.barecodeImage,
      barcodeImages: req.barcodeData.barcodeImages,
      doctor: doctor._id,
      doctorId: doctor._id,
      patientProfileId: profileResult.profile._id,
      appointmentDate,
      appointmentDateUtc: appointmentDate,
      clinicLocalDateKey: getClinicDateKey(appointmentDate),
      specialtyId: doctor.specialtyId,
      bookedByUserId: req.userId,
      status: "booked",
      occupiesSlot: true,
      confirmationState: "normal",
      source: "walk_in",
    }], { session });
    await session.commitTransaction();

    if (email) {
      await sendAppointmentConfirmation({
        to: email,
        appointmentId: appointment._id,
        barcodeText: appointment.barcodeToken,
        barcodeImage: appointment.barcodeImage,
        barcodeImages: appointment.barcodeImages,
        appointmentDate: appointment.appointmentDateUtc,
        locale: req.language || "fr",
      });
    }
    return res.status(201).json({
      status: httpStatusText.SUCCESS,
      data: {
        appointment,
        patientProfile: profileResult.profile,
        possibleDuplicates: profileResult.possibleDuplicates,
      },
    });
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    if (error.code === 11000) return fail(res, 409, "Slot is booked", "SLOT_BOOKED");
    return next(error);
  } finally {
    await session.endSession();
  }
};

module.exports = { createWalkIn };
