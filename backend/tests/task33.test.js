const mongoose = require("mongoose");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const IdentityLinkAudit = require("../models/IdentityLinkAudit");
const { linkPatientProfile } = require("../services/patientLinkService");

describe("TASK-33 in-person patient linking", () => {
  it("requires in-person method and explicit attestation", async () => {
    const profile = await PatientProfile.create({
      firstName: "Walk-in",
      lastName: "Person",
      phone: "+21622123456",
    });
    const user = await User.create({
      name: "Online person",
      email: `link-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21622123456",
      password: "hashed",
    });

    await expect(linkPatientProfile(profile._id, {
      userId: user._id,
      method: "phone",
      attestation: "confirmed",
      actorUserId: new mongoose.Types.ObjectId(),
    })).rejects.toMatchObject({ code: "IN_PERSON_LINK_REQUIRED" });
    await expect(linkPatientProfile(profile._id, {
      userId: user._id,
      method: "in_person",
      attestation: "",
      actorUserId: new mongoose.Types.ObjectId(),
    })).rejects.toMatchObject({ code: "ATTESTATION_REQUIRED" });
  });

  it("links both records and audits only the attestation fact", async () => {
    const profile = await PatientProfile.create({
      firstName: "Walk-in",
      lastName: "Person",
      phone: "+21622123456",
    });
    const user = await User.create({
      name: "Online person",
      email: `linked-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    const actorUserId = new mongoose.Types.ObjectId();

    const linked = await linkPatientProfile(profile._id, {
      userId: user._id,
      method: "in_person",
      attestation: "Identity checked in person",
      actorUserId,
    });

    expect(linked.userId.toString()).toBe(user._id.toString());
    expect((await User.findById(user._id)).patientProfileId.toString())
      .toBe(profile._id.toString());
    const audit = await IdentityLinkAudit.findOne({ patientProfileId: profile._id });
    expect(audit).toMatchObject({
      actorUserId,
      method: "in_person",
      attestationProvided: true,
    });
    expect(audit.attestation).toBeUndefined();
  });
});
