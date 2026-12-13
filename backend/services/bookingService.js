const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const DoctorDayLock = require("../models/DoctorDayLock");
const User = require("../models/User");
const {
  resolveBookingPatientProfile,
  createPatientProfile,
} = require("./patientProfileService");
const { resolveUserScope } = require("./scopeService");
const {
  sendAppointmentConfirmation,
} = require("./notifications/notificationService");
const { getClinicDateKey } = require("../utils/timezone");
const { getClinicTimezone, getPrivacyPolicyVersion } = require("./clinicConfigService");
const { generateBarcodeToken } = require("./barcodeService");
const { computeDoctorAvailability } = require("./availabilityService");
const { PhoneInUseError, assertPhoneNotDoctors } = require("./phoneOwnershipService");
const { createAccountInviteLink } = require("./authTokenService");
const { logger } = require("../utils/logger");

class BookingError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const validateBookingInput = ({ doctorId, appointmentDate, now }) => {
  if (!mongoose.Types.ObjectId.isValid(doctorId)) {
    throw new BookingError(400, "INVALID_DOCTOR_ID", "Invalid doctor id");
  }
  const appointmentTime = new Date(appointmentDate);
  if (Number.isNaN(appointmentTime.getTime())) {
    throw new BookingError(400, "INVALID_APPOINTMENT_DATE", "Invalid appointment date");
  }
  if (appointmentTime.getTime() <= now.getTime()) {
    throw new BookingError(
      400,
      "APPOINTMENT_DATE_IN_PAST",
      "Appointment date must be in the future"
    );
  }
  return appointmentTime;
};

// Creates the doctor's day lock outside any transaction, so that the upsert
// inside a booking transaction only ever updates (a concurrent insert of the
// same lock would fail with a non-retryable duplicate key error).
const ensureDoctorDayLock = async (doctorId, dateKey) => {
  try {
    await DoctorDayLock.updateOne(
      { doctorId, dateKey },
      { $setOnInsert: { version: 0 } },
      { upsert: true }
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }
};

// Must run inside the booking transaction, before reading availability: two
// bookings for the same doctor and day then write-conflict, and withTransaction
// retries the loser, which sees the winner's appointment (PLAN §5).
const lockDoctorDay = (doctorId, dateKey, session) =>
  DoctorDayLock.findOneAndUpdate(
    { doctorId, dateKey },
    { $inc: { version: 1 } },
    { upsert: true, returnDocument: "after", session }
  );

// The requested start must be one of the doctor's free slots. Returns the slot
// length to store on the appointment.
const assertSlotAvailable = async ({ doctorId, appointmentTime, dateKey, now, session }) => {
  const { durationMinutes, days } = await computeDoctorAvailability({
    doctorId,
    from: dateKey,
    to: dateKey,
    now,
    session,
  });
  const start = appointmentTime.toISOString();
  const free = days.some((day) => day.slots.some((slot) => slot.start === start));
  if (!free) {
    throw new BookingError(409, "SLOT_NOT_AVAILABLE", "This slot is not available");
  }
  return durationMinutes;
};

/**
 * Shared by online, walk-in and follow-up bookings: checks the slot against
 * availability and creates the booked appointment. Must run inside a
 * transaction (`session`) whose first operation was lockDoctorDay for this
 * doctor and day.
 */
const reserveSlot = async ({ session, doctor, appointmentTime, dateKey, now, fields }) => {
  const durationMinutes = await assertSlotAvailable({
    doctorId: doctor._id,
    appointmentTime,
    dateKey,
    now,
    session,
  });
  const [appointment] = await Appointment.create(
    [
      {
        ...fields,
        barcodeToken: generateBarcodeToken(),
        doctorId: doctor._id,
        specialtyId: doctor.specialtyId,
        appointmentDateUtc: appointmentTime,
        clinicLocalDateKey: dateKey,
        durationMinutes,
        status: "booked",
      },
    ],
    { session }
  );
  return appointment;
};

// Ticket recipient: the linked account email, else the profile email, else none.
const resolveTicketRecipient = async (profile) => {
  if (profile.userId) {
    const user = await User.findById(profile.userId).select("email");
    if (user?.email) return { to: user.email, recipientUserId: user._id };
  }
  if (profile.email) return { to: profile.email, recipientUserId: null };
  return null;
};

const mapProfileError = (error) => {
  if (error?.code === "PATIENT_NOT_FOUND") {
    return new BookingError(404, "PATIENT_NOT_FOUND", error.message);
  }
  if (error?.code === "USER_NOT_FOUND") {
    return new BookingError(401, "UNAUTHORIZED", "Unauthorized");
  }
  return error;
};

const mapDuplicateKeyError = (error) => {
  if (error?.code !== 11000) return error;
  if (error.keyPattern?.patientProfileId) {
    return new BookingError(400, "PATIENT_ALREADY_HAS_TICKET", "Patient already have ticket");
  }
  return new BookingError(409, "SLOT_BOOKED", "This slot is already booked");
};

/**
 * Books one appointment for the actor.
 * - patient: always books for their own profile; patientProfileId is refused.
 * - staff/admin: books for any profile (with or without a user account);
 *   staff only for doctors in their specialty scope.
 * - staff/admin may pass `newPatient` instead of `patientProfileId`: the
 *   profile is created in the same transaction as the appointment.
 * The start must be a free slot from availability (T33); only occupying
 * appointments (booked, checked_in) count toward the per-day duplicate rule.
 */
const bookAppointment = async ({
  actor,
  doctorId,
  appointmentDate,
  patientProfileId,
  newPatient = null,
  source = "online",
  locale = "fr",
  now = new Date(),
  notificationService = { sendAppointmentConfirmation },
}) => {
  const roles = actor.roles || [];
  const hasAdminRole = roles.includes("admin");
  const isStaff = roles.includes("staff");
  const isPatientActor = !hasAdminRole && !isStaff;

  const hasProfileId = patientProfileId !== undefined && patientProfileId !== null;
  if (isPatientActor && (hasProfileId || newPatient)) {
    throw new BookingError(
      403,
      "PATIENT_PROFILE_NOT_ALLOWED",
      "Patients cannot book for another profile"
    );
  }

  // T35: a patient books only after proving the email address the ticket goes to.
  if (isPatientActor) {
    const user = actor.user ?? (await User.findById(actor.userId).select("emailVerified consent"));
    if (user?.emailVerified !== true) {
      throw new BookingError(403, "EMAIL_NOT_VERIFIED", "Verify your email address before booking");
    }
    // T42: a raised policy version must be accepted again before booking.
    if (user?.consent?.version !== (await getPrivacyPolicyVersion())) {
      throw new BookingError(403, "CONSENT_REQUIRED", "Accept the current privacy policy before booking");
    }
  }

  const appointmentTime = validateBookingInput({ doctorId, appointmentDate, now });
  const timeZone = await getClinicTimezone();
  const clinicLocalDateKey = getClinicDateKey(appointmentTime, timeZone);

  if (!(await Doctor.exists({ _id: doctorId }))) {
    throw new BookingError(404, "DOCTOR_NOT_FOUND", "doctor not found");
  }
  if (newPatient?.phone) {
    try {
      await assertPhoneNotDoctors(newPatient.phone);
    } catch (error) {
      if (error instanceof PhoneInUseError) {
        throw new BookingError(409, error.code, error.message);
      }
      throw error;
    }
  }
  await ensureDoctorDayLock(doctorId, clinicLocalDateKey);

  const session = await mongoose.startSession();
  let appointment;
  let profile;
  try {
    // withTransaction retries the whole callback on TransientTransactionError
    // (the write conflict on the day lock), so it must not keep state between runs.
    await session.withTransaction(async () => {
      await lockDoctorDay(doctorId, clinicLocalDateKey, session);

      const doctor = await Doctor.findById(doctorId).session(session);
      if (!doctor) throw new BookingError(404, "DOCTOR_NOT_FOUND", "doctor not found");
      if (doctor.status === "suspended") {
        throw new BookingError(400, "DOCTOR_SUSPENDED", "Doctor is suspended");
      }

      if (isStaff && !hasAdminRole) {
        const scope = await resolveUserScope(actor.user);
        if (!scope.canAccessSpecialty(doctor.specialtyId)) {
          throw new BookingError(403, "DOCTOR_OUT_OF_SCOPE", "Doctor is outside your scope");
        }
      }

      if (newPatient) {
        ({ profile } = await createPatientProfile({
          ...newPatient,
          source: "walk_in",
          session,
        }));
      } else {
        try {
          profile = await resolveBookingPatientProfile({
            actorUserId: actor.userId,
            roles,
            clientPatientProfileId: patientProfileId,
            session,
          });
        } catch (error) {
          throw mapProfileError(error);
        }
      }

      const existing = await Appointment.findOne({
        patientProfileId: profile._id,
        doctorId: doctor._id,
        clinicLocalDateKey,
        occupiesSlot: true,
      }).session(session);
      if (existing) {
        throw new BookingError(400, "PATIENT_ALREADY_HAS_TICKET", "Patient already have ticket");
      }

      appointment = await reserveSlot({
        session,
        doctor,
        appointmentTime,
        dateKey: clinicLocalDateKey,
        now,
        fields: {
          patientProfileId: profile._id,
          bookedByUserId: actor.userId,
          source,
        },
      });
    });
  } catch (error) {
    throw mapDuplicateKeyError(error);
  } finally {
    await session.endSession();
  }

  const recipient = await resolveTicketRecipient(profile);
  if (recipient) {
    // T56: a walk-in whose email has no account is invited to activate one.
    // A failed invite never blocks the ticket.
    const inviteLink = recipient.recipientUserId
      ? null
      : await createAccountInviteLink(profile, { now }).catch((error) => {
          logger.error("account invite failed", { error });
          return null;
        });
    await notificationService.sendAppointmentConfirmation({
      ...(inviteLink
        ? { invite: { link: inviteLink, patientName: `${profile.firstName} ${profile.lastName || ""}`.trim() } }
        : {}),
      to: recipient.to,
      recipientUserId: recipient.recipientUserId,
      appointmentId: appointment._id,
      barcodeText: appointment.barcodeToken,
      appointmentDate: appointment.appointmentDateUtc,
      locale,
    });
  }

  return appointment;
};

module.exports = {
  BookingError,
  bookAppointment,
  ensureDoctorDayLock,
  lockDoctorDay,
  reserveSlot,
  validateBookingInput,
  resolveTicketRecipient,
};
