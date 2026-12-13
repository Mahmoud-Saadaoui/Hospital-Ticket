const mongoose = require("mongoose");
const PatientProfile = require("../models/PatientProfile");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
const { normalizePhone } = require("../utils/normalizePhone");
const { resolveUserScope } = require("./scopeService");
const { maskPhone, escapeRegex } = require("./workspaceService");
const { recordAdminAction } = require("./auditService");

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

  // T56: a claimed walk-in profile is an empty shell; its appointments moved.
  const filter = { $or: or, mergedInto: null };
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

const normalizeEmailInput = (email) => {
  if (typeof email !== "string") return null;
  const value = email.trim().toLowerCase();
  return value && value.length <= 254 && value.includes("@") ? value : null;
};

// Profiles with the same phone, email, or full name, checked before creation.
// T56: `emailHasAccount` says the email belongs to an account (the email
// itself is never returned), so staff book on that patient's profile.
const checkDuplicatePatientProfiles = async ({ firstName, lastName, phone, email } = {}) => {
  const or = [];
  const normalizedPhone = typeof phone === "string" ? normalizePhone(phone) : null;
  if (normalizedPhone) or.push({ phoneNormalized: normalizedPhone });
  const normalizedEmail = normalizeEmailInput(email);
  if (normalizedEmail) or.push({ email: normalizedEmail });
  const name = normalizeName(String(firstName || ""), String(lastName || ""));
  if (name) or.push({ normalizedName: name });
  if (!or.length) return { possibleDuplicates: [], emailHasAccount: false };
  const [profiles, account] = await Promise.all([
    PatientProfile.find({ $or: or, mergedInto: null })
      .limit(SEARCH_LIMIT)
      .select("firstName lastName phone phoneNormalized email userId")
      .lean(),
    normalizedEmail ? User.exists({ email: normalizedEmail }) : null,
  ]);
  return {
    possibleDuplicates: profiles.map(toProfileSummary),
    emailHasAccount: Boolean(account),
  };
};

const claimError = (code, message) => Object.assign(new Error(message), { code });

// T56: walk-in profiles the account may take over. The email owner already
// gets these tickets by email, so listing them discloses nothing new.
const claimableFilter = (user) => ({
  source: "walk_in",
  userId: null,
  anonymizedAt: null,
  mergedInto: null,
  email: user.email,
  claimDeclinedBy: { $ne: user._id },
});

const loadVerifiedPatient = async (userId, { session = null } = {}) => {
  const user = await User.findById(userId).select("email emailVerified").session(session);
  if (!user) throw claimError("USER_NOT_FOUND", "User not found");
  return user;
};

/** First name, last name and appointment count only; empty until the email is verified. */
const listClaimableProfiles = async (userId) => {
  const user = await loadVerifiedPatient(userId);
  if (user.emailVerified !== true || !user.email) return [];
  const profiles = await PatientProfile.find(claimableFilter(user))
    .sort({ createdAt: 1 })
    .limit(SEARCH_LIMIT)
    .select("firstName lastName")
    .lean();
  return Promise.all(
    profiles.map(async (profile) => ({
      _id: profile._id,
      firstName: profile.firstName,
      lastName: profile.lastName || "",
      appointmentCount: await Appointment.countDocuments({ patientProfileId: profile._id }),
    }))
  );
};

/**
 * T56: moves a walk-in profile's appointments to the account's own profile,
 * in one transaction. Every condition is checked again. Throws
 * EMAIL_NOT_VERIFIED, PATIENT_NOT_FOUND, or CLAIM_CONFLICT (two active
 * appointments with one doctor on one day: nothing moves).
 */
const claimWalkInProfile = async ({ userId, profileId, now = new Date() }) => {
  if (!mongoose.Types.ObjectId.isValid(profileId)) {
    throw claimError("PATIENT_NOT_FOUND", "Patient profile not found");
  }
  const user = await loadVerifiedPatient(userId);
  if (user.emailVerified !== true || !user.email) {
    throw claimError("EMAIL_NOT_VERIFIED", "Verify your email address first");
  }
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const walkIn = await PatientProfile.findOne({
        _id: profileId,
        ...claimableFilter(user),
      }).session(session);
      if (!walkIn) throw claimError("PATIENT_NOT_FOUND", "Patient profile not found");
      const own = await ensurePatientProfileForUser(user._id, { session });

      const active = await Appointment.find({ patientProfileId: walkIn._id, occupiesSlot: true })
        .select("doctorId clinicLocalDateKey")
        .session(session)
        .lean();
      for (const row of active) {
        const clash = await Appointment.exists({
          patientProfileId: own._id,
          doctorId: row.doctorId,
          clinicLocalDateKey: row.clinicLocalDateKey,
          occupiesSlot: true,
        }).session(session);
        if (clash) throw claimError("CLAIM_CONFLICT", "Two active appointments would collide");
      }

      const moved = await Appointment.updateMany(
        { patientProfileId: walkIn._id },
        { $set: { patientProfileId: own._id } },
        { session }
      );
      await PatientProfile.updateOne(
        { _id: walkIn._id },
        {
          $set: {
            claimedAt: now,
            claimedBy: user._id,
            claimMethod: "verified_email",
            mergedInto: own._id,
            phone: null,
            phoneNormalized: null,
            phoneVerified: false,
            email: null,
            emailVerified: false,
          },
        },
        { session }
      );
      await recordAdminAction(
        {
          actorUserId: user._id,
          action: "patient.claim_walk_in",
          targetType: "PatientProfile",
          targetId: walkIn._id,
          meta: { mergedInto: own._id, movedAppointments: moved.modifiedCount },
        },
        { session }
      );
      result = { profileId: String(own._id), movedAppointments: moved.modifiedCount };
    });
  } catch (error) {
    // A concurrent booking slipped in between the check and the move.
    if (error?.code === 11000) {
      throw claimError("CLAIM_CONFLICT", "Two active appointments would collide");
    }
    throw error;
  } finally {
    await session.endSession();
  }
  return result;
};

/** T56: "No, this is not me". The question does not come back. */
const declineWalkInProfile = async ({ userId, profileId }) => {
  if (!mongoose.Types.ObjectId.isValid(profileId)) {
    throw claimError("PATIENT_NOT_FOUND", "Patient profile not found");
  }
  const user = await loadVerifiedPatient(userId);
  if (!user.email) throw claimError("PATIENT_NOT_FOUND", "Patient profile not found");
  const updated = await PatientProfile.updateOne(
    { _id: profileId, ...claimableFilter(user) },
    { $addToSet: { claimDeclinedBy: user._id } }
  );
  if (updated.matchedCount !== 1) {
    throw claimError("PATIENT_NOT_FOUND", "Patient profile not found");
  }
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
  claimWalkInProfile,
  declineWalkInProfile,
  listClaimableProfiles,
  toProfileSummary,
  SEARCH_LIMIT,
};
