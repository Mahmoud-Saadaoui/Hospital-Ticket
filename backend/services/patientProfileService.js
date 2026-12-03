const mongoose = require("mongoose");
const PatientProfile = require("../models/PatientProfile");
const User = require("../models/User");
const { normalizePhone } = require("../utils/normalizePhone");

const splitName = (name = "") => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts.shift() || "Patient",
    lastName: parts.join(" "),
  };
};

const profileFromUser = (user) => {
  const { firstName, lastName } = splitName(user.name);
  return {
    firstName,
    lastName,
    userId: user._id,
    phone: user.phone || null,
    phoneVerified: user.phoneVerified === true,
    email: user.email || null,
    emailVerified: user.emailVerified === true,
    profilePhoto: user.profilePhoto,
    source: "online",
  };
};

const ensurePatientProfileForUser = async (userId, { session } = {}) => {
  const existing = await PatientProfile.findOne({ userId }).session(session || null);
  if (existing) return existing;
  const user = await User.findById(userId).session(session || null);
  if (!user) {
    const error = new Error("User not found");
    error.code = "USER_NOT_FOUND";
    throw error;
  }
  const [profile] = await PatientProfile.create([profileFromUser(user)], {
    ...(session ? { session } : {}),
  });
  return profile;
};

const findDuplicatePhoneProfiles = async (phone, { excludeId } = {}) => {
  const normalized = normalizePhone(phone);
  if (!normalized) return [];
  return PatientProfile.find({
    phoneNormalized: normalized,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).select("firstName lastName phone email userId");
};

module.exports = {
  splitName,
  profileFromUser,
  ensurePatientProfileForUser,
  findDuplicatePhoneProfiles,
};
