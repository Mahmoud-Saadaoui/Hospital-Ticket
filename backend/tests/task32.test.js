const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const {
  createPatientProfile,
} = require("../services/patientProfileService");

describe("TASK-32 walk-in patient profiles", () => {
  it("allows duplicate phones but returns a duplicate warning", async () => {
    await PatientProfile.create({
      firstName: "Existing",
      lastName: "Person",
      phone: "+21622123456",
    });

    const result = await createPatientProfile({
      firstName: "New",
      lastName: "Person",
      phone: "+21622123456",
      email: "new@example.com",
      source: "walk_in",
    });

    expect(result.possibleDuplicates).toHaveLength(1);
    expect(result.profile.phoneNormalized).toBe("+21622123456");
    await expect(PatientProfile.countDocuments()).resolves.toBe(2);
  });

  it("creates a profile without requiring an online User", async () => {
    const result = await createPatientProfile({
      firstName: "Walk",
      lastName: "In",
      email: "walk@example.com",
    });
    expect(result.profile.userId).toBeNull();
    expect(result.profile.source).toBe("walk_in");
    expect(await User.countDocuments()).toBe(0);
  });
});
