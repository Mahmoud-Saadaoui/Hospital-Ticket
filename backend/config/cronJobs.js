const cleanupAppointments = () => {
  // Deliberately disabled in TASK-03. Status-based expiry belongs to TASK-27,
  // after Appointment.status and its audit trail exist.
  return { enabled: false, writesPerformed: 0 };
};

const { transitionAppointmentStatus } = require("../services/appointmentService");
const Appointment = require("../models/Appointment");

const markEligibleNoShow = async ({ now = new Date() } = {}) => {
  const appointments = await Appointment.find({
    status: "booked",
    appointmentDateUtc: { $lt: now },
  }).select("_id");
  let updated = 0;
  for (const appointment of appointments) {
    try {
      await transitionAppointmentStatus({
        appointmentId: appointment._id,
        toStatus: "no_show",
        source: "cron",
        reason: "Clinic cutoff passed",
        now,
      });
      updated += 1;
    } catch (error) {
      if (error.code !== "INVALID_STATUS_TRANSITION") throw error;
    }
  }
  return { updated };
};

cleanupAppointments.markEligibleNoShow = markEligibleNoShow;

module.exports = cleanupAppointments;
