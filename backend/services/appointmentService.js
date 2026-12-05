const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
// Registered for populate in listAdminAppointments.
require("../models/PatientProfile");
require("../models/Specialty");

const OCCUPYING_STATUSES = new Set(["booked", "checked_in"]);
const ALLOWED_TRANSITIONS = {
  booked: new Set(["checked_in", "cancelled", "no_show"]),
  checked_in: new Set(["completed", "cancelled"]),
  completed: new Set(),
  cancelled: new Set(),
  no_show: new Set(),
};

const transitionAppointmentStatus = async ({
  appointmentId,
  toStatus,
  actorUserId = null,
  reason = null,
  source = "api",
  now = new Date(),
}) => {
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) {
    const error = new Error("Appointment not found");
    error.code = "APPOINTMENT_NOT_FOUND";
    throw error;
  }
  if (!ALLOWED_TRANSITIONS[appointment.status]?.has(toStatus)) {
    const error = new Error("Invalid appointment status transition");
    error.code = "INVALID_STATUS_TRANSITION";
    throw error;
  }

  const fromStatus = appointment.status;
  appointment.status = toStatus;
  appointment.occupiesSlot = OCCUPYING_STATUSES.has(toStatus);
  if (toStatus === "checked_in") {
    appointment.checkedInAt = now;
    appointment.checkedInBy = actorUserId;
  }
  if (toStatus === "completed") {
    appointment.completedAt = now;
    appointment.completedBy = actorUserId;
  }
  if (toStatus === "cancelled") {
    appointment.cancelledAt = now;
    appointment.cancelledBy = actorUserId;
    appointment.cancelReason = reason;
  }
  if (toStatus === "no_show") {
    appointment.noShowAt = now;
    appointment.noShowBy = actorUserId;
  }
  await appointment.save();
  await AppointmentStatusAudit.create({
    appointmentId: appointment._id,
    fromStatus,
    toStatus,
    actorUserId,
    reason,
    source,
    createdAt: now,
    updatedAt: now,
  });
  return appointment;
};

const personName = (profile) =>
  profile ? `${profile.firstName || ""} ${profile.lastName || ""}`.trim() || null : null;

// Interim admin list (L04). Returns names only: no contact data.
const listAdminAppointments = async () => {
  const appointments = await Appointment.find()
    .sort({ appointmentDate: -1 })
    .select("appointmentDate barcode status doctor patient patientProfileId specialtyId")
    .populate({
      path: "doctor",
      select: "fullName specialtyId",
      populate: { path: "specialtyId", select: "key name" },
    })
    .populate("patientProfileId", "firstName lastName")
    .populate("patient", "name")
    .populate("specialtyId", "key name")
    .lean();

  return appointments.map((appointment) => {
    const specialty = appointment.specialtyId || appointment.doctor?.specialtyId || null;
    return {
      _id: appointment._id,
      appointmentDate: appointment.appointmentDate,
      barcode: appointment.barcode,
      status: appointment.status,
      patient: {
        name: personName(appointment.patientProfileId) || appointment.patient?.name || null,
      },
      doctor: appointment.doctor
        ? { _id: appointment.doctor._id, fullName: appointment.doctor.fullName }
        : null,
      specialty: specialty
        ? { _id: specialty._id, key: specialty.key, name: specialty.name }
        : null,
    };
  });
};

module.exports = {
  OCCUPYING_STATUSES,
  ALLOWED_TRANSITIONS,
  transitionAppointmentStatus,
  listAdminAppointments,
};
