const mongoose = require("mongoose");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const { CLINIC_TIMEZONE } = require("../config/clinic");

const SEED_SPECIALTIES = [
  { key: "dental", name: { fr: "Dentisterie", en: "Dental", ar: "طب الأسنان" } },
  { key: "children", name: { fr: "Pédiatrie", en: "Children", ar: "طب الأطفال" } },
  { key: "cardiology", name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" } },
  { key: "ophthalmology", name: { fr: "Ophtalmologie", en: "Ophthalmology", ar: "طب العيون" } },
];

const seedSpecialties = async ({ dryRun = true, mode = "single" } = {}) => {
  if (!dryRun) throw new Error("This migration is dry-run only; no data was changed");
  const existing = await Specialty.countDocuments();
  const config = await ClinicConfig.findOne({ singletonKey: "default" }).lean();
  return {
    dryRun: true,
    timezone: CLINIC_TIMEZONE,
    mode,
    wouldCreate: mode === "single" ? (existing ? 0 : 1) : SEED_SPECIALTIES.length,
    existingSpecialties: existing,
    existingMode: config?.specialtyMode || "single",
  };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply specialty migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      mode: process.argv.includes("--multi") ? "multi" : "single",
      wouldCreate: process.argv.includes("--multi") ? SEED_SPECIALTIES.length : 1,
      timezone: CLINIC_TIMEZONE,
    }));
  }
}

module.exports = { SEED_SPECIALTIES, seedSpecialties };
