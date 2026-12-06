const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const { transitionAppointmentStatus } = require("../services/appointmentService");

const DEFAULT_GRACE_MINUTES = 60;

// Marks `booked` appointments whose start + grace period is already past.
// Idempotent: a second run finds nothing left in `booked` and updates 0.
const markEligibleNoShow = async ({ now = new Date() } = {}) => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("noShowGraceMinutes")
    .lean();
  const graceMinutes = config?.noShowGraceMinutes ?? DEFAULT_GRACE_MINUTES;
  const cutoff = new Date(now.getTime() - graceMinutes * 60 * 1000);

  const appointments = await Appointment.find({
    status: "booked",
    appointmentDateUtc: { $lt: cutoff },
  }).select("_id");

  let updated = 0;
  for (const appointment of appointments) {
    try {
      await transitionAppointmentStatus({
        appointmentId: appointment._id,
        toStatus: "no_show",
        source: "cron",
        reason: "No-show grace period passed",
        now,
      });
      updated += 1;
    } catch (error) {
      // Another actor changed the status between the find and the update.
      if (error.code !== "INVALID_STATUS_TRANSITION") throw error;
    }
  }
  return { updated };
};

module.exports = { markEligibleNoShow, DEFAULT_GRACE_MINUTES };
