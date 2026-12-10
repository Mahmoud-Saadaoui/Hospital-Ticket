const crypto = require("crypto");
const AuthToken = require("../models/AuthToken");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const { resolveUserRoles } = require("./scopeService");
const { parseAppOrigins } = require("../config/env");
const { assertPasswordPolicy, hashPassword } = require("./passwordPolicy");
const { revokeUserSessions } = require("./refreshSessionService");

const HOUR_MS = 60 * 60 * 1000;
const EMAIL_VERIFY_TTL_MS = 24 * HOUR_MS;
const RESEND_COOLDOWN_MS = 60 * 1000;
// Verification emails per user in any 24 h window (registration included).
const MAX_VERIFY_EMAILS_PER_DAY = 5;
const PASSWORD_RESET_TTL_MS = HOUR_MS;
const MAX_RESET_EMAILS_PER_DAY = 5;

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const issueAuthToken = async ({ userId, purpose, ttlMs, now = new Date() }) => {
  const token = crypto.randomBytes(32).toString("base64url");
  await AuthToken.create({
    userId,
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
const consumeAuthToken = async ({ token, purpose, now = new Date() }) => {
  if (typeof token !== "string" || !token || token.length > 200) return null;
  return AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(token), purpose, usedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { returnDocument: "after" }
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

module.exports = {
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
