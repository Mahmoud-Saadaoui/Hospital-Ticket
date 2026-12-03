const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");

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

module.exports = { OCCUPYING_STATUSES, ALLOWED_TRANSITIONS, transitionAppointmentStatus };
