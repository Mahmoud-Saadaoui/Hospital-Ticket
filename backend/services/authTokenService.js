const crypto = require("crypto");
const AuthToken = require("../models/AuthToken");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const { resolveUserRoles } = require("./scopeService");
const { parseAppOrigins } = require("../config/env");

const HOUR_MS = 60 * 60 * 1000;
const EMAIL_VERIFY_TTL_MS = 24 * HOUR_MS;
const RESEND_COOLDOWN_MS = 60 * 1000;
// Verification emails per user in any 24 h window (registration included).
const MAX_VERIFY_EMAILS_PER_DAY = 5;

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
    { new: true }
  );
};

// Only patients verify their email (D1: admin-created accounts are trusted).
const needsEmailVerification = (user) =>
  Boolean(user?.email) &&
  user.emailVerified !== true &&
  user.isActive !== false &&
  resolveUserRoles(user).every((role) => role === "patient");

const verificationLink = (token) => {
  const [origin] = parseAppOrigins(process.env) || [];
  return `${origin || ""}/verify-email?token=${encodeURIComponent(token)}`;
};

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

const canResendVerification = async (userId, now) => {
  const recent = await AuthToken.find({
    userId,
    purpose: "email_verify",
    createdAt: { $gte: new Date(now.getTime() - 24 * HOUR_MS) },
  })
    .sort({ createdAt: -1 })
    .select("createdAt")
    .lean();
  if (recent.length >= MAX_VERIFY_EMAILS_PER_DAY) return false;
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
  if (!(await canResendVerification(user._id, now))) return { sent: false };
  await sendVerificationEmail(user, { locale, now, notificationService });
  return { sent: true };
};

const verifyEmailToken = async ({ token, now = new Date() }) => {
  const record = await consumeAuthToken({ token, purpose: "email_verify", now });
  if (!record) return null;
  const user = await User.findByIdAndUpdate(
    record.userId,
    { $set: { emailVerified: true } },
    { new: true }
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

module.exports = {
  EMAIL_VERIFY_TTL_MS,
  MAX_VERIFY_EMAILS_PER_DAY,
  RESEND_COOLDOWN_MS,
  consumeAuthToken,
  hashToken,
  issueAuthToken,
  needsEmailVerification,
  resendVerificationEmail,
  sendVerificationEmail,
  verifyEmailToken,
};
