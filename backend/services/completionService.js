const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const PatientProfile = require("../models/PatientProfile");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const { resolveUserScope } = require("./scopeService");
const { getClinicDateKey } = require("../utils/timezone");
const { getClinicTimezone } = require("./clinicConfigService");
const { sendAppointmentConfirmation } = require("./notifications/notificationService");
const {
  resolveTicketRecipient,
  ensureDoctorDayLock,
  lockDoctorDay,
  reserveSlot,
} = require("./bookingService");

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
  // Follow-up input is checked before the transaction; the slot itself is
  // checked against availability inside it (T33, same path as every booking).
  let followUpDate = null;
  let followUpDateKey = null;
  if (followUp) {
    if (!mongoose.Types.ObjectId.isValid(followUp.doctorId) || !followUp.date) {
      throw errorWithCode("FOLLOW_UP_REQUIRED_DATA", "Follow-up data is incomplete");
    }
    followUpDate = new Date(followUp.date);
    if (Number.isNaN(followUpDate.getTime())) {
      throw errorWithCode("FOLLOW_UP_REQUIRED_DATA", "Follow-up slot is invalid");
    }
    if (followUpDate.getTime() <= now.getTime()) {
      throw errorWithCode("APPOINTMENT_DATE_IN_PAST", "Follow-up date must be in the future");
    }
    if (!(await Doctor.exists({ _id: followUp.doctorId }))) {
      throw errorWithCode("DOCTOR_OUT_OF_SCOPE", "Follow-up doctor is unavailable");
    }
    followUpDateKey = getClinicDateKey(followUpDate, await getClinicTimezone());
    await ensureDoctorDayLock(followUp.doctorId, followUpDateKey);
  }

  const session = await mongoose.startSession();
  let completed;
  let followUpAppointment = null;
  let appointment;
  try {
    // Retried as a whole on a write conflict, so it keeps no state between runs.
    await session.withTransaction(async () => {
      followUpAppointment = null;
      if (followUp) await lockDoctorDay(followUp.doctorId, followUpDateKey, session);

      appointment = await Appointment.findById(appointmentId).session(session);
      if (!appointment) throw errorWithCode("APPOINTMENT_NOT_FOUND", "Appointment not found");
      const scope = await resolveUserScope(actor);
      if (!scope.canAccessSpecialty(appointment.specialtyId)) {
        throw errorWithCode("WRONG_DEPARTMENT", "Appointment is outside your department");
      }
      if (appointment.status !== "checked_in") {
        throw errorWithCode("COMPLETION_NOT_ALLOWED", "Appointment cannot be completed");
      }

      let followDoctor = null;
      if (followUp) {
        followDoctor = await Doctor.findById(followUp.doctorId).session(session);
        if (!followDoctor || followDoctor.status === "suspended") {
          throw errorWithCode("DOCTOR_OUT_OF_SCOPE", "Follow-up doctor is unavailable");
        }
        if (!scope.canAccessSpecialty(followDoctor.specialtyId)) {
          throw errorWithCode("DOCTOR_OUT_OF_SCOPE", "Follow-up doctor is outside your scope");
        }
      }

      // Guarded on the status so two concurrent completions cannot both win.
      completed = await Appointment.findOneAndUpdate(
        { _id: appointment._id, status: "checked_in" },
        { $set: { status: "completed", occupiesSlot: false, completedAt: now, completedBy: actorUserId } },
        { returnDocument: "after", session }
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

      // Reserved after the completion frees the visit (occupiesSlot: false):
      // otherwise a same-day follow-up with the same doctor hit the unique
      // {patientProfileId, doctorId, clinicLocalDateKey} index (found by T52).
      // A failure here rolls the completion back with the transaction.
      if (followDoctor) {
        followUpAppointment = await reserveSlot({
          session,
          doctor: followDoctor,
          appointmentTime: followUpDate,
          dateKey: followUpDateKey,
          now,
          fields: {
            patientProfileId: appointment.patientProfileId,
            bookedByUserId: actorUserId,
            source: "follow_up",
            followUpOf: appointment._id,
          },
        });
      }
    });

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
    if (error.code === 11000) {
      error.code = "FOLLOW_UP_SLOT_BOOKED";
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

module.exports = { completeAppointment };
