const mongoose = require("mongoose");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const IdentityLinkAudit = require("../models/IdentityLinkAudit");

const linkError = (code, message) => Object.assign(new Error(message), { code });

const linkPatientProfile = async (
  patientProfileId,
  { userId, method, attestation, actorUserId }
) => {
  if (method !== "in_person") {
    throw linkError("IN_PERSON_LINK_REQUIRED", "In-person identity verification is required");
  }
  if (typeof attestation !== "string" || !attestation.trim()) {
    throw linkError("ATTESTATION_REQUIRED", "Identity attestation is required");
  }
  if (
    !mongoose.Types.ObjectId.isValid(patientProfileId) ||
    !mongoose.Types.ObjectId.isValid(userId) ||
    !mongoose.Types.ObjectId.isValid(actorUserId)
  ) {
    throw linkError("INVALID_IDENTITY_LINK", "Invalid identity link");
  }

  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    // Sequential: operations on one transaction session must not run in parallel.
    const profile = await PatientProfile.findById(patientProfileId).session(session);
    const user = await User.findById(userId).session(session);
    if (!profile || !user) throw linkError("IDENTITY_LINK_NOT_FOUND", "Profile or user not found");
    if (profile.userId && String(profile.userId) !== String(userId)) {
      throw linkError("PROFILE_ALREADY_LINKED", "Profile is already linked");
    }
    if (user.patientProfileId && String(user.patientProfileId) !== String(patientProfileId)) {
      throw linkError("USER_ALREADY_LINKED", "User is already linked");
    }

    profile.userId = user._id;
    profile.email = user.email;
    profile.emailVerified = user.emailVerified === true;
    profile.claimedAt = new Date();
    profile.claimedBy = actorUserId;
    profile.claimMethod = "in_person";
    user.patientProfileId = profile._id;
    await profile.save({ session });
    await user.save({ session });
    await IdentityLinkAudit.create([{
      patientProfileId: profile._id,
      userId: user._id,
      actorUserId,
      method: "in_person",
      attestationProvided: true,
    }], { session });
    await session.commitTransaction();
    return profile;
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    throw error;
  } finally {
    await session.endSession();
  }
};

module.exports = { linkPatientProfile };
