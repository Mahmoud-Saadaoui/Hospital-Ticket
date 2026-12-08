const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const User = require("../models/User");
const {
  resolveBookingPatientProfile,
  createPatientProfile,
} = require("./patientProfileService");
const { resolveUserScope } = require("./scopeService");
const {
  sendAppointmentConfirmation,
} = require("./notifications/notificationService");
const { getClinicDateKey, isValidClinicSlot } = require("../utils/timezone");

const DAILY_CAPACITY_PER_DOCTOR = 16;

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
  if (!isValidClinicSlot(appointmentTime)) {
    throw new BookingError(
      400,
      "INVALID_APPOINTMENT_SLOT",
      "Appointments are only available every half hour from 8am to 4pm"
    );
  }
  return appointmentTime;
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
  return new BookingError(409, "APPOINTMENT_BOOKED", "Appointment is booked");
};

/**
 * Books one appointment for the actor.
 * - patient: always books for their own profile; patientProfileId is refused.
 * - staff/admin: books for any profile (with or without a user account);
 *   staff only for doctors in their specialty scope.
 * - staff/admin may pass `newPatient` instead of `patientProfileId`: the
 *   profile is created in the same transaction as the appointment.
 * Only occupying appointments (booked, checked_in) count toward the
 * per-day duplicate rule and the doctor's daily capacity.
 */
const bookAppointment = async ({
  actor,
  doctorId,
  appointmentDate,
  patientProfileId,
  newPatient = null,
  source = "online",
  barcodeData,
  locale = "fr",
  now = new Date(),
  notificationService = { sendAppointmentConfirmation },
}) => {
  const roles = actor.roles || [];
  const isAdmin = roles.includes("admin");
  const isStaff = roles.includes("staff");
  const isPatientActor = !isAdmin && !isStaff;

  const hasProfileId = patientProfileId !== undefined && patientProfileId !== null;
  if (isPatientActor && (hasProfileId || newPatient)) {
    throw new BookingError(
      403,
      "PATIENT_PROFILE_NOT_ALLOWED",
      "Patients cannot book for another profile"
    );
  }

  const appointmentTime = validateBookingInput({ doctorId, appointmentDate, now });
  const clinicLocalDateKey = getClinicDateKey(appointmentTime);

  const session = await mongoose.startSession();
  let appointment;
  let profile;
  try {
    session.startTransaction();

    const doctor = await Doctor.findById(doctorId).session(session);
    if (!doctor) throw new BookingError(404, "DOCTOR_NOT_FOUND", "doctor not found");
    if (doctor.status === "suspended") {
      throw new BookingError(400, "DOCTOR_SUSPENDED", "Doctor is suspended");
    }

    if (isStaff && !isAdmin) {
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

    const dailyCount = await Appointment.countDocuments({
      doctorId: doctor._id,
      clinicLocalDateKey,
      occupiesSlot: true,
    }).session(session);
    if (dailyCount >= DAILY_CAPACITY_PER_DOCTOR) {
      throw new BookingError(400, "TICKETS_FULLY_BOOKED", "All tickets for today are booked");
    }

    [appointment] = await Appointment.create(
      [
        {
          barcode: barcodeData.barcodeText,
          barcodeToken: barcodeData.barcodeText,
          barcodeImage: barcodeData.barecodeImage,
          barcodeImages: barcodeData.barcodeImages,
          doctor: doctor._id,
          doctorId: doctor._id,
          patient: profile.userId || null,
          patientProfileId: profile._id,
          appointmentDate: appointmentTime,
          appointmentDateUtc: appointmentTime,
          clinicLocalDateKey,
          specialtyId: doctor.specialtyId,
          bookedByUserId: actor.userId,
          status: "booked",
          occupiesSlot: true,
          confirmationState: "normal",
          source,
        },
      ],
      { session }
    );

    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    throw mapDuplicateKeyError(error);
  } finally {
    await session.endSession();
  }

  const recipient = await resolveTicketRecipient(profile);
  if (recipient) {
    await notificationService.sendAppointmentConfirmation({
      to: recipient.to,
      recipientUserId: recipient.recipientUserId,
      appointmentId: appointment._id,
      barcodeText: appointment.barcodeToken || appointment.barcode,
      barcodeImage: appointment.barcodeImage,
      barcodeImages: appointment.barcodeImages,
      appointmentDate: appointment.appointmentDate,
      locale,
    });
  }

  return appointment;
};

module.exports = {
  BookingError,
  DAILY_CAPACITY_PER_DOCTOR,
  bookAppointment,
  resolveTicketRecipient,
};
