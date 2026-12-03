const mongoose = require("mongoose");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const { resolveBookingPatientProfile } = require("../services/patientProfileService");

describe("TASK-23 booking owner resolution", () => {
  it("always resolves a patient booking to the authenticated user's profile", async () => {
    const patient = await User.create({
      name: "Online patient",
      email: `patient-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    const other = await User.create({
      name: "Other patient",
      email: `other-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    const ownProfile = await PatientProfile.create({
      firstName: "Online",
      lastName: "patient",
      userId: patient._id,
      email: patient.email,
    });
    const otherProfile = await PatientProfile.create({
      firstName: "Other",
      lastName: "patient",
      userId: other._id,
      email: other.email,
    });

    const resolved = await resolveBookingPatientProfile({
      actorUserId: patient._id,
      roles: ["patient"],
      clientPatientProfileId: otherProfile._id,
    });

    expect(resolved._id.toString()).toBe(ownProfile._id.toString());
  });

  it("accepts a profile ID only for staff/admin actors", async () => {
    const patient = await User.create({
      name: "Profile owner",
      email: `owner-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    const profile = await PatientProfile.create({
      firstName: "Profile",
      lastName: "owner",
      userId: patient._id,
      email: patient.email,
    });

    await expect(resolveBookingPatientProfile({
      actorUserId: new mongoose.Types.ObjectId(),
      roles: ["staff"],
      clientPatientProfileId: profile._id,
    })).resolves.toMatchObject({ _id: profile._id });
  });
});
