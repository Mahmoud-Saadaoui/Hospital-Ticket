const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");

const buildPatientProfileMigrationPlan = ({
  users,
  profiles,
  appointments,
}) => {
  const profileByUser = new Map(
    profiles.filter((profile) => profile.userId).map((profile) => [
      String(profile.userId),
      profile,
    ])
  );
  const userIds = new Set(users.map((user) => String(user._id)));
  const profilesToCreate = users
    .filter((user) => !profileByUser.has(String(user._id)))
    .map((user) => ({ userId: String(user._id) }));
  const appointmentsToLink = [];
  const appointmentsPendingProfile = [];
  const orphans = [];
  for (const appointment of appointments) {
    if (!appointment.patient) continue;
    const userId = String(appointment.patient);
    const profile = profileByUser.get(userId);
    if (!userIds.has(userId)) {
      orphans.push({ appointmentId: String(appointment._id), patientId: userId });
      continue;
    }
    if (!profile) {
      appointmentsPendingProfile.push({
        appointmentId: String(appointment._id),
        userId,
      });
      continue;
    }
    appointmentsToLink.push({
      appointmentId: String(appointment._id),
      patientProfileId: String(profile._id),
    });
  }
  return {
    profilesToCreate,
    appointmentsToLink,
    appointmentsPendingProfile,
    orphans,
  };
};

const migratePatientProfiles = async ({ dryRun = true } = {}) => {
  if (!dryRun) {
    throw new Error("This migration is dry-run only; no data was changed");
  }
  const [users, profiles, appointments] = await Promise.all([
    User.find().select("_id name phone email emailVerified profilePhoto").lean(),
    PatientProfile.find().select("_id userId").lean(),
    Appointment.find().select("_id patient patientProfileId").lean(),
  ]);
  return {
    dryRun: true,
    ...buildPatientProfileMigrationPlan({ users, profiles, appointments }),
  };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply patient profile migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      note: "No database was connected; no data was changed.",
    }));
  }
}

module.exports = {
  buildPatientProfileMigrationPlan,
  migratePatientProfiles,
};
