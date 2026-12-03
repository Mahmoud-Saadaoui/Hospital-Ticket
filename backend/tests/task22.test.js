const mongoose = require("mongoose");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
const PatientProfile = require("../models/PatientProfile");
const {
  ensurePatientProfileForUser,
  findDuplicatePhoneProfiles,
} = require("../services/patientProfileService");
const {
  buildPatientProfileMigrationPlan,
} = require("../scripts/migratePatientProfiles");

describe("TASK-22 patient profiles", () => {
  it("is idempotent and allows duplicate patient phone warnings", async () => {
    const first = await User.create({
      name: "First Patient",
      email: `first-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21622123456",
      password: "hashed",
    });
    const second = await User.create({
      name: "Second Patient",
      email: `second-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21622123456",
      password: "hashed",
    });

    const profile = await ensurePatientProfileForUser(first._id);
    const sameProfile = await ensurePatientProfileForUser(first._id);
    await ensurePatientProfileForUser(second._id);

    expect(sameProfile._id.toString()).toBe(profile._id.toString());
    await expect(PatientProfile.countDocuments()).resolves.toBe(2);
    await expect(findDuplicatePhoneProfiles("+21622123456")).resolves.toHaveLength(2);
  });

  it("plans profile creation, appointment links, and orphan quarantine without writes", () => {
    const userId = new mongoose.Types.ObjectId();
    const profileId = new mongoose.Types.ObjectId();
    const appointmentId = new mongoose.Types.ObjectId();
    const plan = buildPatientProfileMigrationPlan({
      users: [
        { _id: userId, name: "Existing Patient", phone: "+21622123456" },
      ],
      profiles: [{ _id: profileId, userId }],
      appointments: [
        { _id: appointmentId, patient: userId },
        { _id: new mongoose.Types.ObjectId(), patient: new mongoose.Types.ObjectId() },
      ],
    });

    expect(plan.profilesToCreate).toHaveLength(0);
    expect(plan.appointmentsToLink).toEqual([
      expect.objectContaining({ appointmentId: appointmentId.toString(), patientProfileId: profileId.toString() }),
    ]);
    expect(plan.orphans).toHaveLength(1);
  });
});
