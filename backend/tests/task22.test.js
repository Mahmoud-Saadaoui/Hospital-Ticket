const mongoose = require("mongoose");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
const PatientProfile = require("../models/PatientProfile");
const {
  ensurePatientProfileForUser,
  findDuplicatePhoneProfiles,
} = require("../services/patientProfileService");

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

});
