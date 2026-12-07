const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const { resolveUserScope } = require("./scopeService");
const { generateBarcodeImages, generateBarcodeToken } = require("./barcodeService");
const { getClinicDateKey, isValidClinicSlot } = require("../utils/timezone");
const { sendAppointmentConfirmation } = require("./notifications/notificationService");
const { resolveTicketRecipient } = require("./bookingService");

const errorWithCode = (code, message) => Object.assign(new Error(message), { code });

// The user's email first, then the patient profile's email (walk-ins have no user).
const resolveRecipient = async (appointment) => {
  const profile = appointment.patientProfileId
    ? await PatientProfile.findById(appointment.patientProfileId).select("userId email")
    : null;
  if (profile) return resolveTicketRecipient(profile);
  const user = appointment.patient
    ? await User.findById(appointment.patient).select("email")
    : null;
  return user?.email ? { to: user.email, recipientUserId: user._id } : null;
};

const completeAppointment = async (
  appointmentId,
  { actorUserId, actor, followUp, notificationService = { sendAppointmentConfirmation }, now = new Date() }
) => {
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const appointment = await Appointment.findById(appointmentId).session(session);
    if (!appointment) throw errorWithCode("APPOINTMENT_NOT_FOUND", "Appointment not found");
    const scope = await resolveUserScope(actor);
    if (!scope.canAccessSpecialty(appointment.specialtyId)) {
      throw errorWithCode("WRONG_DEPARTMENT", "Appointment is outside your department");
    }
    if (appointment.status !== "checked_in") {
      throw errorWithCode("COMPLETION_NOT_ALLOWED", "Appointment cannot be completed");
    }

    let followUpAppointment = null;
    if (followUp) {
      if (!mongoose.Types.ObjectId.isValid(followUp.doctorId) || !followUp.date) {
        throw errorWithCode("FOLLOW_UP_REQUIRED_DATA", "Follow-up data is incomplete");
      }
      const followUpDate = new Date(followUp.date);
      if (Number.isNaN(followUpDate.getTime()) || !isValidClinicSlot(followUpDate)) {
        throw errorWithCode("FOLLOW_UP_REQUIRED_DATA", "Follow-up slot is invalid");
      }
      if (followUpDate.getTime() <= now.getTime()) {
        throw errorWithCode("APPOINTMENT_DATE_IN_PAST", "Follow-up date must be in the future");
      }
      const followDoctor = await Doctor.findById(followUp.doctorId).session(session);
      if (!followDoctor || followDoctor.status === "suspended") {
        throw errorWithCode("DOCTOR_OUT_OF_SCOPE", "Follow-up doctor is unavailable");
      }
      if (!scope.canAccessSpecialty(followDoctor.specialtyId)) {
        throw errorWithCode("DOCTOR_OUT_OF_SCOPE", "Follow-up doctor is outside your scope");
      }
      const token = generateBarcodeToken();
      const images = await generateBarcodeImages(token);
      [followUpAppointment] = await Appointment.create([{
        barcode: token,
        barcodeToken: token,
        barcodeImage: images.code128,
        barcodeImages: images,
        doctor: followDoctor._id,
        doctorId: followDoctor._id,
        patient: appointment.patient,
        patientProfileId: appointment.patientProfileId,
        appointmentDate: followUpDate,
        appointmentDateUtc: followUpDate,
        clinicLocalDateKey: getClinicDateKey(followUpDate),
        specialtyId: followDoctor.specialtyId,
        bookedByUserId: actorUserId,
        status: "booked",
        occupiesSlot: true,
        confirmationState: "normal",
        source: "follow_up",
        followUpOf: appointment._id,
      }], { session });
    }

    // Guarded on the status so two concurrent completions cannot both win.
    const completed = await Appointment.findOneAndUpdate(
      { _id: appointment._id, status: "checked_in" },
      { $set: { status: "completed", occupiesSlot: false, completedAt: now, completedBy: actorUserId } },
      { new: true, session }
    );
    if (!completed) {
      throw errorWithCode("COMPLETION_NOT_ALLOWED", "Appointment cannot be completed");
    }
    await AppointmentStatusAudit.create([{
      appointmentId: appointment._id,
      fromStatus: "checked_in",
      toStatus: "completed",
      actorUserId,
      source: "api",
      createdAt: now,
      updatedAt: now,
    }], { session });
    await session.commitTransaction();

    if (followUpAppointment) {
      const recipient = await resolveRecipient(appointment);
      if (recipient) {
        await notificationService.sendAppointmentConfirmation({
          ...recipient,
          appointmentId: followUpAppointment._id,
          barcodeText: followUpAppointment.barcodeToken,
          barcodeImage: followUpAppointment.barcodeImage,
          barcodeImages: followUpAppointment.barcodeImages,
          appointmentDate: followUpAppointment.appointmentDateUtc,
        });
      }
    }
    return { appointment: completed, followUp: followUpAppointment };
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    if (error.code === 11000 || error.code === 112) {
      error.code = "FOLLOW_UP_SLOT_BOOKED";
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

module.exports = { completeAppointment };
