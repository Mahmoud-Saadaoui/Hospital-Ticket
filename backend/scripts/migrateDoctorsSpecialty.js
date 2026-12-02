const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");

const LEGACY_ALIASES = new Map([
  ["opthalmology", "ophthalmology"],
]);

const buildDoctorSpecialtyReport = ({ doctors, specialties }) => {
  const byValue = new Map();
  for (const specialty of specialties) {
    byValue.set(String(specialty.key).toLowerCase(), specialty);
    if (specialty.name?.en) {
      byValue.set(String(specialty.name.en).toLowerCase(), specialty);
    }
  }

  const mapped = [];
  const unmapped = [];
  const orphans = [];
  for (const doctor of doctors) {
    if (!doctor.specialty) {
      orphans.push({ doctorId: String(doctor._id) });
      continue;
    }
    const raw = String(doctor.specialty).trim().toLowerCase();
    const specialty = byValue.get(LEGACY_ALIASES.get(raw) || raw);
    if (!specialty) {
      unmapped.push({ doctorId: String(doctor._id), legacySpecialty: doctor.specialty });
      continue;
    }
    mapped.push({ doctorId: String(doctor._id), specialtyId: String(specialty._id) });
  }
  return { mapped, unmapped, orphans };
};

const migrateDoctorsSpecialty = async ({ dryRun = true } = {}) => {
  if (!dryRun) {
    throw new Error("This migration is dry-run only; no data was changed");
  }
  const [doctors, specialties] = await Promise.all([
    Doctor.find({ specialtyId: { $exists: false } }).select("_id specialty").lean(),
    Specialty.find().select("_id key name active").lean(),
  ]);
  return {
    dryRun: true,
    ...buildDoctorSpecialtyReport({ doctors, specialties }),
  };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply doctor specialty migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      note: "No database was connected; the migration is read-only.",
    }));
  }
}

module.exports = {
  LEGACY_ALIASES,
  buildDoctorSpecialtyReport,
  migrateDoctorsSpecialty,
};
