const Appointment = require("../models/Appointment");

const reportLegacyBarcodes = async ({ dryRun = true } = {}) => {
  if (!dryRun) {
    throw new Error("This migration is dry-run only; no data was changed");
  }
  const appointments = await Appointment.find({
    barcode: /^HOSP-/,
    legacyBarcode: null,
  }).select("_id barcode").lean();
  return {
    dryRun: true,
    wouldPreserve: appointments.map(({ _id, barcode }) => ({
      appointmentId: String(_id),
      legacyBarcode: barcode,
    })),
  };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply legacy barcode migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      note: "No database was connected; no data was changed.",
    }));
  }
}

module.exports = { reportLegacyBarcodes };
