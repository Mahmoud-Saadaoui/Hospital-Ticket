const Appointment = require("../models/Appointment");

const buildAppointmentStatusMigrationPlan = (
  appointments,
  now = new Date()
) => appointments.map((appointment) => ({
  appointmentId: String(appointment._id),
  proposedStatus:
    new Date(appointment.appointmentDate) > now ? "booked" : "review_required",
  occupiesSlot: new Date(appointment.appointmentDate) > now,
  source: "migration",
}));

const migrateAppointmentStatus = async ({ dryRun = true } = {}) => {
  if (!dryRun) {
    throw new Error("This migration is dry-run only; no data was changed");
  }
  const appointments = await Appointment.find()
    .select("_id appointmentDate status")
    .lean();
  return {
    dryRun: true,
    plan: buildAppointmentStatusMigrationPlan(appointments),
  };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply appointment status migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      note: "No database was connected; no data was changed.",
    }));
  }
}

module.exports = {
  buildAppointmentStatusMigrationPlan,
  migrateAppointmentStatus,
};
