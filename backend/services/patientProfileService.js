const mongoose = require("mongoose");
const PatientProfile = require("../models/PatientProfile");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
const { normalizePhone } = require("../utils/normalizePhone");
const { resolveUserScope } = require("./scopeService");
const { maskPhone, escapeRegex } = require("./workspaceService");

const SEARCH_LIMIT = 20;
const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 100;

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

const createPatientProfile = async ({
  firstName,
  lastName = "",
  phone,
  email,
  source = "walk_in",
  session,
}) => {
  const possibleDuplicates = phone
    ? await findDuplicatePhoneProfiles(phone)
    : [];
  const [profile] = await PatientProfile.create([{
    firstName: String(firstName || "").trim(),
    lastName: String(lastName || "").trim(),
    phone: phone || null,
    email: email || null,
    source,
    userId: null,
  }], {
    ...(session ? { session } : {}),
  });
  return { profile, possibleDuplicates };
};

// Staff-facing view of a profile: name and masked phone only.
const toProfileSummary = (profile) => ({
  _id: profile._id,
  firstName: profile.firstName,
  lastName: profile.lastName || "",
  phone: maskPhone(profile.phoneNormalized || profile.phone),
  hasEmail: Boolean(profile.email),
  hasAccount: Boolean(profile.userId),
});

const normalizeName = (firstName = "", lastName = "") =>
  `${firstName} ${lastName}`.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Search profiles by name or phone, at most 20 results.
 * Admins (and staff with all specialties) search every profile; other staff
 * only profiles with an appointment in one of their specialties.
 */
const searchPatientProfiles = async ({ actor, q }) => {
  const query = typeof q === "string" ? q.trim().slice(0, MAX_QUERY_LENGTH) : "";
  if (query.length < MIN_QUERY_LENGTH) return [];

  const or = [
    { normalizedName: new RegExp(escapeRegex(query.toLowerCase().replace(/\s+/g, " "))) },
  ];
  const digits = query.replace(/\D/g, "");
  if (digits.length >= 3) or.push({ phoneNormalized: new RegExp(escapeRegex(digits)) });

  const filter = { $or: or };
  const scope = await resolveUserScope(actor);
  if (!scope.allSpecialties) {
    const seenIds = await Appointment.distinct("patientProfileId", {
      specialtyId: { $in: scope.specialtyIds },
    });
    filter._id = { $in: seenIds };
  }

  const profiles = await PatientProfile.find(filter)
    .sort({ updatedAt: -1 })
    .limit(SEARCH_LIMIT)
    .select("firstName lastName phone phoneNormalized email userId")
    .lean();
  return profiles.map(toProfileSummary);
};

// Profiles with the same phone or the same full name, checked before creation.
const checkDuplicatePatientProfiles = async ({ firstName, lastName, phone } = {}) => {
  const or = [];
  const normalizedPhone = typeof phone === "string" ? normalizePhone(phone) : null;
  if (normalizedPhone) or.push({ phoneNormalized: normalizedPhone });
  const name = normalizeName(String(firstName || ""), String(lastName || ""));
  if (name) or.push({ normalizedName: name });
  if (!or.length) return [];
  const profiles = await PatientProfile.find({ $or: or })
    .limit(SEARCH_LIMIT)
    .select("firstName lastName phone phoneNormalized email userId")
    .lean();
  return profiles.map(toProfileSummary);
};

const resolveBookingPatientProfile = async ({
  actorUserId,
  roles = [],
  clientPatientProfileId,
  session,
}) => {
  // Staff and admin book for a chosen profile (with or without an account).
  // Anyone else books only for their own profile.
  const isStaffOrAdmin = roles.includes("admin") || roles.includes("staff");
  if (!isStaffOrAdmin) {
    return ensurePatientProfileForUser(actorUserId, { session });
  }
  if (
    !clientPatientProfileId ||
    !mongoose.Types.ObjectId.isValid(clientPatientProfileId)
  ) {
    const error = new Error("Patient profile is required");
    error.code = "PATIENT_NOT_FOUND";
    throw error;
  }
  const profile = await PatientProfile.findById(clientPatientProfileId).session(
    session || null
  );
  if (!profile) {
    const error = new Error("Patient profile not found");
    error.code = "PATIENT_NOT_FOUND";
    throw error;
  }
  return profile;
};

module.exports = {
  splitName,
  profileFromUser,
  ensurePatientProfileForUser,
  findDuplicatePhoneProfiles,
  resolveBookingPatientProfile,
  createPatientProfile,
  searchPatientProfiles,
  checkDuplicatePatientProfiles,
  toProfileSummary,
  SEARCH_LIMIT,
};
