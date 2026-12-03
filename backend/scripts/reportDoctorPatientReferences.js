const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");

const buildDoctorPatientReferenceReport = ({ doctors, appointments }) => {
  const appointmentPatients = new Set(
    appointments.map((appointment) =>
      `${appointment.doctor}:${appointment.patient}`
    )
  );
  return doctors.map((doctor) => ({
    doctorId: String(doctor._id),
    legacyPatientCount: doctor.patients?.length || 0,
    appointmentPatientReferences: [...appointmentPatients].filter((value) =>
      value.startsWith(`${doctor._id}:`)
    ).length,
  }));
};

const reportDoctorPatientReferences = async ({ dryRun = true } = {}) => {
  if (!dryRun) {
    throw new Error("This report is dry-run only; no data was changed");
  }
  const [doctors, appointments] = await Promise.all([
    Doctor.find().select("_id patients").lean(),
    Appointment.find().select("doctor patient").lean(),
  ]);
  return {
    dryRun: true,
    reports: buildDoctorPatientReferenceReport({ doctors, appointments }),
  };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply doctor patient migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      note: "No database was connected; no data was changed.",
    }));
  }
}

module.exports = {
  buildDoctorPatientReferenceReport,
  reportDoctorPatientReferences,
};
