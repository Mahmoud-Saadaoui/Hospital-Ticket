const Doctor = require("../models/Doctor");

const initializeDoctorStatus = async ({ dryRun = true } = {}) => {
  if (!dryRun) {
    throw new Error("This migration is dry-run only; no data was changed");
  }
  const missingStatus = await Doctor.countDocuments({
    status: { $exists: false },
  });
  return {
    dryRun: true,
    wouldSetActive: missingStatus,
    note: "Existing doctors are treated as active until an approved migration writes status.",
  };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply doctor status migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      wouldSetActive: 0,
      note: "No database was connected; no data was changed.",
    }));
  }
}

module.exports = { initializeDoctorStatus };
