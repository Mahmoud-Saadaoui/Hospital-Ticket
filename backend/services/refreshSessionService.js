const crypto = require("crypto");
const RefreshSession = require("../models/RefreshSession");
const User = require("../models/User");
const { loadCurrentUser } = require("./scopeService");

const REFRESH_SESSION_DAYS = 7;

const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const sessionError = (code, message) => {
  const error = new Error(message);
  error.code = code;
  return error;
};

const createRefreshSession = async (userId, { now = new Date() } = {}) => {
  const token = crypto.randomBytes(48).toString("base64url");
  const expiresAt = new Date(
    now.getTime() + REFRESH_SESSION_DAYS * 24 * 60 * 60 * 1000
  );
  const session = await RefreshSession.create({
    userId,
    tokenHash: hashToken(token),
    expiresAt,
  });
  // T44: login, registration, Google login and refresh all pass here.
  await User.updateOne({ _id: userId }, { $set: { lastLoginAt: now } });
  const safeSession = session.toObject();
  delete safeSession.tokenHash;
  return { token, session: safeSession };
};

// A token rotated this recently is answered with a plain 401 instead of a
// reuse alarm. Two tabs restored at the same moment both send the same cookie;
// the loser must not log the user out everywhere. No token is issued to it.
const ROTATION_GRACE_MS = 10 * 1000;

const revokeUserSessions = async (userId, reason, { now = new Date() } = {}) =>
  RefreshSession.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: now, revokedReason: reason } }
  );

const isWithinRotationGrace = (session, now) =>
  session.revokedReason === "rotated" &&
  now.getTime() - session.revokedAt.getTime() < ROTATION_GRACE_MS;

// Exchanges a refresh token for a new one. The old session is revoked with
// replacedBy pointing at the new one. Presenting a revoked token (outside the
// grace window) is treated as theft: every session of that user is revoked.
const rotateRefreshSession = async (token, { now = new Date() } = {}) => {
  if (typeof token !== "string" || !token) {
    throw sessionError("UNAUTHORIZED", "Unauthorized");
  }
  const tokenHash = hashToken(token);
  const session = await RefreshSession.findOne({ tokenHash });
  if (!session) throw sessionError("UNAUTHORIZED", "Unauthorized");

  if (session.revokedAt) {
    if (!isWithinRotationGrace(session, now)) {
      await revokeUserSessions(session.userId, "reuse_detected", { now });
    }
    throw sessionError("UNAUTHORIZED", "Unauthorized");
  }
  if (session.expiresAt <= now) {
    throw sessionError("UNAUTHORIZED", "Unauthorized");
  }

  const user = await loadCurrentUser(session.userId);
  if (!user) {
    await RefreshSession.updateOne(
      { _id: session._id },
      { $set: { revokedAt: now, revokedReason: "account_deactivated" } }
    );
    throw sessionError("ACCOUNT_INACTIVE", "Account is inactive");
  }

  // Claim the old session atomically so two parallel requests cannot both rotate it.
  const claimed = await RefreshSession.findOneAndUpdate(
    { _id: session._id, revokedAt: null },
    { $set: { revokedAt: now, revokedReason: "rotated", lastUsedAt: now } },
    { returnDocument: "after" }
  );
  if (!claimed) throw sessionError("UNAUTHORIZED", "Unauthorized");

  const next = await createRefreshSession(user._id, { now });
  await RefreshSession.updateOne(
    { _id: session._id },
    { $set: { replacedBy: next.session._id } }
  );
  return { user, token: next.token, session: next.session };
};

const revokeRefreshSession = async (token, reason = "logout", { now = new Date() } = {}) => {
  if (typeof token !== "string" || !token) return;
  await RefreshSession.updateOne(
    { tokenHash: hashToken(token), revokedAt: null },
    { $set: { revokedAt: now, revokedReason: reason } }
  );
};

module.exports = {
  REFRESH_SESSION_DAYS,
  ROTATION_GRACE_MS,
  hashToken,
  createRefreshSession,
  rotateRefreshSession,
  revokeRefreshSession,
  revokeUserSessions,
};
