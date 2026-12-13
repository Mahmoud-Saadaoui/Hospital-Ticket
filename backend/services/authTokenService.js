const crypto = require("crypto");
const mongoose = require("mongoose");
const AuthToken = require("../models/AuthToken");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const { resolveUserRoles } = require("./scopeService");
const { parseAppOrigins } = require("../config/env");
const { assertPasswordPolicy, hashPassword } = require("./passwordPolicy");
const { revokeUserSessions } = require("./refreshSessionService");
const { syncOwnerContacts } = require("./contactRegistryService");
const { getPrivacyPolicyVersion } = require("./clinicConfigService");

const HOUR_MS = 60 * 60 * 1000;
const EMAIL_VERIFY_TTL_MS = 24 * HOUR_MS;
const RESEND_COOLDOWN_MS = 60 * 1000;
// Verification emails per user in any 24 h window (registration included).
const MAX_VERIFY_EMAILS_PER_DAY = 5;
const PASSWORD_RESET_TTL_MS = HOUR_MS;
const MAX_RESET_EMAILS_PER_DAY = 5;
// T56: the invite rides on the ticket email, which may be read days later.
const ACCOUNT_INVITE_TTL_MS = 30 * 24 * HOUR_MS;

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const issueAuthToken = async ({
  userId = null,
  patientProfileId = null,
  purpose,
  ttlMs,
  now = new Date(),
}) => {
  const token = crypto.randomBytes(32).toString("base64url");
  await AuthToken.create({
    userId,
    patientProfileId,
    purpose,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + ttlMs),
    // Explicit so the cooldown and the daily cap follow the injected clock.
    createdAt: now,
  });
  return token;
};

// Atomically marks the token used, so two concurrent requests cannot both
// consume it. Returns the token document or null (unknown, used, or expired).
const consumeAuthToken = async ({ token, purpose, now = new Date(), session = null }) => {
  if (typeof token !== "string" || !token || token.length > 200) return null;
  return AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(token), purpose, usedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { returnDocument: "after", session }
  );
};

// Only patients verify their email (D1: admin-created accounts are trusted).
const needsEmailVerification = (user) =>
  Boolean(user?.email) &&
  user.emailVerified !== true &&
  user.isActive !== false &&
  resolveUserRoles(user).every((role) => role === "patient");

const appLink = (path, token) => {
  const [origin] = parseAppOrigins(process.env) || [];
  return `${origin || ""}${path}?token=${encodeURIComponent(token)}`;
};
const verificationLink = (token) => appLink("/verify-email", token);

const defaultNotificationService = () =>
  require("./notifications/notificationService").notificationService;

const sendVerificationEmail = async (
  user,
  { locale = "fr", now = new Date(), notificationService = defaultNotificationService() } = {}
) => {
  const token = await issueAuthToken({
    userId: user._id,
    purpose: "email_verify",
    ttlMs: EMAIL_VERIFY_TTL_MS,
    now,
  });
  return notificationService.sendEmailVerification({
    to: user.email,
    recipientUserId: user._id,
    link: verificationLink(token),
    locale,
  });
};

// Cooldown between two emails of the same purpose, and a daily cap.
const canSendTokenEmail = async ({ userId, purpose, maxPerDay, now }) => {
  const recent = await AuthToken.find({
    userId,
    purpose,
    createdAt: { $gte: new Date(now.getTime() - 24 * HOUR_MS) },
  })
    .sort({ createdAt: -1 })
    .select("createdAt")
    .lean();
  if (recent.length >= maxPerDay) return false;
  const last = recent[0];
  return !last || now.getTime() - last.createdAt.getTime() >= RESEND_COOLDOWN_MS;
};

// The caller always answers with the same generic response: the result only
// says whether an email went out, for tests.
const resendVerificationEmail = async ({ email, locale, now = new Date(), notificationService }) => {
  if (typeof email !== "string") return { sent: false };
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > 254) return { sent: false };
  const user = await User.findOne({ email: normalized });
  if (!needsEmailVerification(user)) return { sent: false };
  const allowed = await canSendTokenEmail({
    userId: user._id,
    purpose: "email_verify",
    maxPerDay: MAX_VERIFY_EMAILS_PER_DAY,
    now,
  });
  if (!allowed) return { sent: false };
  await sendVerificationEmail(user, { locale, now, notificationService });
  return { sent: true };
};

const verifyEmailToken = async ({ token, now = new Date() }) => {
  const record = await consumeAuthToken({ token, purpose: "email_verify", now });
  if (!record) return null;
  const user = await User.findByIdAndUpdate(
    record.userId,
    { $set: { emailVerified: true } },
    { returnDocument: "after" }
  );
  if (!user) return null;
  await PatientProfile.updateOne({ userId: user._id }, { $set: { emailVerified: true } });
  // Other links still in the inbox are now pointless.
  await AuthToken.updateMany(
    { userId: user._id, purpose: "email_verify", usedAt: null },
    { $set: { usedAt: now } }
  );
  return user;
};

// T36: patients and admins reset a forgotten password by email. Staff
// passwords are set by an admin (D2), so staff never get a reset link.
const canResetPassword = (user) => {
  if (!user?.email || user.isActive === false) return false;
  const roles = resolveUserRoles(user);
  return roles.includes("admin") || (roles.length > 0 && roles.every((role) => role === "patient"));
};

// Patients log in by email; admins by username, so they may give either.
const findResetCandidate = async (identifier) => {
  if (typeof identifier !== "string") return null;
  const normalized = identifier.trim().toLowerCase();
  if (!normalized || normalized.length > 254) return null;
  return User.findOne(normalized.includes("@") ? { email: normalized } : { username: normalized });
};

// The caller always answers with the same generic response: the result only
// says whether an email went out, for tests.
const requestPasswordReset = async ({ identifier, locale = "fr", now = new Date(), notificationService }) => {
  const user = await findResetCandidate(identifier);
  if (!canResetPassword(user)) return { sent: false };
  const allowed = await canSendTokenEmail({
    userId: user._id,
    purpose: "password_reset",
    maxPerDay: MAX_RESET_EMAILS_PER_DAY,
    now,
  });
  if (!allowed) return { sent: false };
  const token = await issueAuthToken({
    userId: user._id,
    purpose: "password_reset",
    ttlMs: PASSWORD_RESET_TTL_MS,
    now,
  });
  await (notificationService || defaultNotificationService()).sendPasswordReset({
    to: user.email,
    recipientUserId: user._id,
    link: appLink("/reset-password", token),
    locale,
  });
  return { sent: true };
};

const tokenError = (code, message) => Object.assign(new Error(message), { code });

// Checks the token and the new password before consuming the token, so a weak
// password does not burn the link. Throws RESET_TOKEN_INVALID or WEAK_PASSWORD.
const resetPassword = async ({ token, password, now = new Date() }) => {
  const invalid = () => tokenError("RESET_TOKEN_INVALID", "Invalid or expired link");
  if (typeof token !== "string" || !token || token.length > 200) throw invalid();
  const pending = await AuthToken.findOne({
    tokenHash: hashToken(token),
    purpose: "password_reset",
    usedAt: null,
    expiresAt: { $gt: now },
  }).lean();
  if (!pending) throw invalid();
  const user = await User.findById(pending.userId).select("+password");
  if (!canResetPassword(user)) throw invalid();
  assertPasswordPolicy(password, { email: user.email, username: user.username });

  const record = await consumeAuthToken({ token, purpose: "password_reset", now });
  if (!record) throw invalid();
  user.password = await hashPassword(password);
  // Following the link proves the patient controls the address.
  const verifiesEmail = user.emailVerified === false;
  if (verifiesEmail) user.emailVerified = true;
  await user.save();
  if (verifiesEmail) {
    await PatientProfile.updateOne({ userId: user._id }, { $set: { emailVerified: true } });
  }
  await AuthToken.updateMany(
    { userId: user._id, purpose: "password_reset", usedAt: null },
    { $set: { usedAt: now } }
  );
  await revokeUserSessions(user._id, "password_reset", { now });
  return user;
};

// T56: a walk-in profile with an email that no account owns can become an
// account. Phone alone never qualifies (a phone is not proof of identity).
const isInvitableProfile = (profile) =>
  Boolean(profile?.email) &&
  profile.source === "walk_in" &&
  !profile.userId &&
  !profile.anonymizedAt &&
  !profile.mergedInto;

// Returns the activation link for the ticket email, or null when the profile
// cannot be invited (no email, already linked, or the email has an account).
const createAccountInviteLink = async (profile, { now = new Date() } = {}) => {
  if (!isInvitableProfile(profile)) return null;
  if (await User.exists({ email: profile.email })) return null;
  const token = await issueAuthToken({
    patientProfileId: profile._id,
    purpose: "account_invite",
    ttlMs: ACCOUNT_INVITE_TTL_MS,
    now,
  });
  return appLink("/accept-invite", token);
};

const inviteError = (code, message) => tokenError(code, message);

/**
 * T56: turns the invited walk-in profile into a patient account. The token is
 * checked before the password, so a weak password does not burn the link.
 * Throws INVITE_INVALID, CONSENT_REQUIRED, WEAK_PASSWORD, USER_ALREADY_EXISTS,
 * or a ContactConflictError.
 */
const acceptAccountInvite = async ({ token, password, acceptPrivacy, now = new Date() }) => {
  const invalid = () => inviteError("INVITE_INVALID", "Invalid or expired invitation");
  if (typeof token !== "string" || !token || token.length > 200) throw invalid();
  const pending = await AuthToken.findOne({
    tokenHash: hashToken(token),
    purpose: "account_invite",
    usedAt: null,
    expiresAt: { $gt: now },
  }).lean();
  if (!pending) throw invalid();
  const profile = await PatientProfile.findById(pending.patientProfileId).lean();
  if (!isInvitableProfile(profile)) throw invalid();
  if (await User.exists({ email: profile.email })) {
    throw inviteError("USER_ALREADY_EXISTS", "User already exists");
  }
  if (acceptPrivacy !== true) {
    throw inviteError("CONSENT_REQUIRED", "You must accept the privacy policy");
  }
  if (typeof password !== "string") throw inviteError("WEAK_PASSWORD", "Weak password");
  assertPasswordPolicy(password, { email: profile.email });

  const hashedPassword = await hashPassword(password);
  const consentVersion = await getPrivacyPolicyVersion();
  const session = await mongoose.startSession();
  let user;
  try {
    await session.withTransaction(async () => {
      const record = await consumeAuthToken({ token, purpose: "account_invite", now, session });
      if (!record) throw invalid();
      [user] = await User.create(
        [
          {
            name: `${profile.firstName} ${profile.lastName || ""}`.trim(),
            email: profile.email,
            ...(profile.phone ? { phone: profile.phone } : {}),
            password: hashedPassword,
            // The link reached this inbox, which proves the address.
            emailVerified: true,
            roles: ["patient"],
            specialtyIds: [],
            consent: { version: consentVersion, acceptedAt: now },
            patientProfileId: profile._id,
          },
        ],
        { session }
      );
      // The same profile gets the account: its appointments stay where they are.
      const linked = await PatientProfile.updateOne(
        { _id: profile._id, userId: null, anonymizedAt: null, mergedInto: null },
        {
          $set: {
            userId: user._id,
            emailVerified: true,
            claimedAt: now,
            claimedBy: user._id,
            claimMethod: "invite",
          },
        },
        { session }
      );
      if (linked.modifiedCount !== 1) throw invalid();
      await syncOwnerContacts({
        ownerType: "User",
        ownerId: user._id,
        email: user.email,
        phone: user.phone,
        session,
      });
      // Other invites for this profile are now pointless.
      await AuthToken.updateMany(
        { patientProfileId: profile._id, purpose: "account_invite", usedAt: null },
        { $set: { usedAt: now } },
        { session }
      );
    });
  } catch (error) {
    // Someone registered this email in the meantime.
    if (error?.code === 11000) {
      throw inviteError("USER_ALREADY_EXISTS", "User already exists");
    }
    throw error;
  } finally {
    await session.endSession();
  }
  return user;
};

module.exports = {
  ACCOUNT_INVITE_TTL_MS,
  acceptAccountInvite,
  createAccountInviteLink,
  isInvitableProfile,
  EMAIL_VERIFY_TTL_MS,
  MAX_RESET_EMAILS_PER_DAY,
  MAX_VERIFY_EMAILS_PER_DAY,
  PASSWORD_RESET_TTL_MS,
  canResetPassword,
  requestPasswordReset,
  resetPassword,
  RESEND_COOLDOWN_MS,
  consumeAuthToken,
  hashToken,
  issueAuthToken,
  needsEmailVerification,
  resendVerificationEmail,
  sendVerificationEmail,
  verifyEmailToken,
};
