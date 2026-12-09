const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const PatientProfile = require("../models/PatientProfile");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const { resolveUserScope } = require("./scopeService");
const { generateBarcodeToken } = require("./barcodeService");
const { getClinicDateKey, isValidClinicSlot } = require("../utils/timezone");
const { getClinicTimezone } = require("./clinicConfigService");
const { sendAppointmentConfirmation } = require("./notifications/notificationService");
const { resolveTicketRecipient } = require("./bookingService");

const errorWithCode = (code, message) => Object.assign(new Error(message), { code });

// The account email first, then the patient profile's email (walk-ins have no account).
const resolveRecipient = async (appointment) => {
  const profile = await PatientProfile.findById(appointment.patientProfileId).select("userId email");
  return profile ? resolveTicketRecipient(profile) : null;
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
      const timeZone = await getClinicTimezone();
      if (Number.isNaN(followUpDate.getTime()) || !isValidClinicSlot(followUpDate, timeZone)) {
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
      [followUpAppointment] = await Appointment.create([{
        barcodeToken: generateBarcodeToken(),
        doctorId: followDoctor._id,
        patientProfileId: appointment.patientProfileId,
        appointmentDateUtc: followUpDate,
        clinicLocalDateKey: getClinicDateKey(followUpDate, timeZone),
        specialtyId: followDoctor.specialtyId,
        bookedByUserId: actorUserId,
        status: "booked",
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
