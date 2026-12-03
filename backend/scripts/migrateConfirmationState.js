const Appointment = require("../models/Appointment");

const reportConfirmationState = async ({ dryRun = true } = {}) => {
  if (!dryRun) {
    throw new Error("This migration is dry-run only; no data was changed");
  }
  const appointments = await Appointment.find({
    confirmationState: { $exists: false },
  }).select("_id");
  return {
    dryRun: true,
    wouldSetNormal: appointments.map(({ _id }) => String(_id)),
  };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply confirmation-state migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      note: "No database was connected; no data was changed.",
    }));
  }
}

module.exports = { reportConfirmationState };
