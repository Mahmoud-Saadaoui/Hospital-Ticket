const Appointment = require("../models/Appointment");
const { transitionAppointmentStatus } = require("./appointmentService");
const { resolveBarcodeLookup } = require("./barcodeService");
const { resolveUserScope } = require("./scopeService");
const { getClinicDateKey } = require("../utils/timezone");
const { getClinicTimezone } = require("./clinicConfigService");

const maskPhone = (phone) => {
  if (typeof phone !== "string" || phone.length < 3) return null;
  return `***${phone.slice(-3)}`;
};

const errorWithCode = (code, message, details = {}) =>
  Object.assign(new Error(message), { code, ...details });

const doctorSummary = (appointment) => ({
  id: appointment.doctorId?._id || appointment.doctorId,
  name: appointment.doctorId?.fullName,
  specialty: appointment.specialtyId,
});

const ensureScope = async (appointment, actor) => {
  if (actor?.roles?.includes("admin")) return;
  const scope = await resolveUserScope(actor);
  if (!scope.canAccessSpecialty(appointment.specialtyId)) {
    const doctor = doctorSummary(appointment);
    throw errorWithCode("WRONG_DEPARTMENT", "Appointment is outside your department", {
      doctor: { id: doctor.id, name: doctor.name },
      specialty: doctor.specialty,
    });
  }
};

const projectAppointment = (appointment) => {
  const profile = appointment.patientProfileId;
  return {
    appointmentId: appointment._id,
    status: appointment.status,
    appointmentDate: appointment.appointmentDateUtc,
    patient: {
      name: profile ? `${profile.firstName} ${profile.lastName || ""}`.trim() : null,
      phone: maskPhone(profile?.phone),
    },
    doctor: doctorSummary(appointment),
  };
};

const loadAppointment = (filter) =>
  Appointment.findOne(filter)
    .populate("doctorId", "fullName")
    .populate("patientProfileId", "firstName lastName phone");

const resolveScannedAppointment = async (barcode, { actor }) => {
  if (typeof barcode !== "string" || !barcode.trim()) {
    throw errorWithCode("INVALID_BARCODE", "Barcode is invalid");
  }
  const appointment = await loadAppointment(resolveBarcodeLookup(barcode));
  if (!appointment) {
    throw errorWithCode("APPOINTMENT_NOT_FOUND", "Appointment not found");
  }
  await ensureScope(appointment, actor);
  return projectAppointment(appointment);
};

const checkInAppointment = async (
  appointmentId,
  { barcode, actorUserId, actor, now = new Date() }
) => {
  const appointment = await loadAppointment({ _id: appointmentId });
  if (!appointment) throw errorWithCode("APPOINTMENT_NOT_FOUND", "Appointment not found");
  if (barcode) {
    const matching = await Appointment.exists({
      ...resolveBarcodeLookup(barcode),
      _id: appointmentId,
    });
    if (!matching) throw errorWithCode("INVALID_BARCODE", "Barcode is invalid");
  }
  await ensureScope(appointment, actor);
  if (appointment.status === "checked_in") return projectAppointment(appointment);
  if (appointment.status === "completed") {
    throw errorWithCode("ALREADY_COMPLETED", "Appointment is already completed");
  }
  if (appointment.status === "cancelled") {
    throw errorWithCode("ALREADY_CANCELLED", "Appointment is already cancelled");
  }
  if (appointment.status === "no_show") {
    throw errorWithCode("ALREADY_NO_SHOW", "Appointment is already marked no-show");
  }
  if (appointment.clinicLocalDateKey !== getClinicDateKey(now, await getClinicTimezone())) {
    throw errorWithCode("CHECK_IN_NOT_ALLOWED", "Check-in is only allowed on the appointment date");
  }

  try {
    await transitionAppointmentStatus({
      appointmentId,
      toStatus: "checked_in",
      actorUserId,
      source: "scan",
      now,
    });
  } catch (error) {
    if (error.code !== "INVALID_STATUS_TRANSITION") throw error;
    const current = await loadAppointment({ _id: appointmentId });
    if (current?.status === "checked_in") return projectAppointment(current);
    throw errorWithCode("CHECK_IN_NOT_ALLOWED", "Check-in is not allowed");
  }
  const result = await loadAppointment({ _id: appointmentId });
  return projectAppointment(result);
};

module.exports = {
  maskPhone,
  resolveScannedAppointment,
  checkInAppointment,
};
