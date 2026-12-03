const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const { resolveBarcodeLookup } = require("./barcodeService");
const { resolveUserScope } = require("./scopeService");
const { getClinicDateKey } = require("../utils/timezone");

const maskPhone = (phone) => {
  if (typeof phone !== "string" || phone.length < 3) return null;
  return `***${phone.slice(-3)}`;
};

const errorWithCode = (code, message, details = {}) =>
  Object.assign(new Error(message), { code, ...details });

const getDoctorForAppointment = (appointment) =>
  appointment.doctorId || appointment.doctor;

const ensureScope = async (appointment, actor) => {
  if (actor?.roles?.includes("admin")) return;
  const scope = await resolveUserScope(actor);
  if (!scope.canAccessSpecialty(appointment.specialtyId || appointment.doctor?.specialtyId)) {
    throw errorWithCode("WRONG_DEPARTMENT", "Appointment is outside your department", {
      doctor: {
        id: appointment.doctor?._id || appointment.doctorId || appointment.doctor,
        name: appointment.doctor?.fullName,
      },
      specialty: appointment.doctor?.specialtyId || appointment.specialtyId,
    });
  }
};

const projectAppointment = (appointment) => {
  const profile = appointment.patientProfileId;
  const patient = appointment.patient;
  const name = profile
    ? `${profile.firstName} ${profile.lastName || ""}`.trim()
    : patient?.name;
  const phone = profile?.phone || patient?.phone;
  return {
    appointmentId: appointment._id,
    status: appointment.status,
    appointmentDate: appointment.appointmentDateUtc || appointment.appointmentDate,
    patient: { name, phone: maskPhone(phone) },
    doctor: {
      id: appointment.doctor?._id || appointment.doctorId || appointment.doctor,
      name: appointment.doctor?.fullName,
      specialty: appointment.doctor?.specialtyId || appointment.specialtyId,
    },
  };
};

const loadAppointment = (filter) =>
  Appointment.findOne(filter)
    .populate("doctor", "fullName specialtyId")
    .populate("patientProfileId", "firstName lastName phone")
    .populate("patient", "name phone");

const resolveScannedAppointment = async (barcode, { actor }) => {
  if (typeof barcode !== "string" || !barcode.trim()) {
    throw errorWithCode("INVALID_BARCODE", "Barcode is invalid");
  }
  const appointment = await loadAppointment(resolveBarcodeLookup(barcode));
  if (!appointment) {
    throw errorWithCode("APPOINTMENT_NOT_FOUND", "Appointment not found");
  }
  try {
    await ensureScope(appointment, actor);
  } catch (error) {
    if (error.code === "WRONG_DEPARTMENT") throw error;
    throw error;
  }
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
  if (getClinicDateKey(appointment.appointmentDateUtc || appointment.appointmentDate) !== getClinicDateKey(now)) {
    throw errorWithCode("CHECK_IN_NOT_ALLOWED", "Check-in is only allowed on the appointment date");
  }

  const updated = await Appointment.findOneAndUpdate(
    { _id: appointmentId, status: "booked" },
    {
      $set: {
        status: "checked_in",
        occupiesSlot: true,
        checkedInAt: now,
        checkedInBy: actorUserId,
      },
    },
    { new: true }
  );
  if (!updated) {
    const current = await loadAppointment({ _id: appointmentId });
    if (current?.status === "checked_in") return projectAppointment(current);
    throw errorWithCode("CHECK_IN_NOT_ALLOWED", "Check-in is not allowed");
  }
  await AppointmentStatusAudit.create({
    appointmentId,
    fromStatus: "booked",
    toStatus: "checked_in",
    actorUserId,
    source: "scan",
    createdAt: now,
    updatedAt: now,
  });
  const result = await loadAppointment({ _id: appointmentId });
  return projectAppointment(result);
};

module.exports = {
  maskPhone,
  resolveScannedAppointment,
  checkInAppointment,
};
