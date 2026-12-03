const crypto = require("crypto");
const RefreshSession = require("../models/RefreshSession");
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
  const safeSession = session.toObject();
  delete safeSession.tokenHash;
  return { token, session: safeSession };
};

const validateRefreshSession = async (token, { now = new Date() } = {}) => {
  if (typeof token !== "string" || !token) {
    throw sessionError("UNAUTHORIZED", "Unauthorized");
  }
  const session = await RefreshSession.findOne({
    tokenHash: hashToken(token),
    revokedAt: null,
    expiresAt: { $gt: now },
  }).select("+tokenHash");
  if (!session) throw sessionError("UNAUTHORIZED", "Unauthorized");

  const user = await loadCurrentUser(session.userId);
  if (!user) {
    await RefreshSession.updateOne(
      { _id: session._id },
      { $set: { revokedAt: now, revokedReason: "account_deactivated" } }
    );
    throw sessionError("ACCOUNT_INACTIVE", "Account is inactive");
  }

  session.lastUsedAt = now;
  await session.save();
  return { session, user };
};

const revokeRefreshSession = async (token, reason = "logout", { now = new Date() } = {}) => {
  if (typeof token !== "string" || !token) return;
  await RefreshSession.updateOne(
    { tokenHash: hashToken(token), revokedAt: null },
    { $set: { revokedAt: now, revokedReason: reason } }
  );
};

const revokeUserSessions = async (userId, reason, { now = new Date() } = {}) =>
  RefreshSession.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: now, revokedReason: reason } }
  );

module.exports = {
  REFRESH_SESSION_DAYS,
  hashToken,
  createRefreshSession,
  validateRefreshSession,
  revokeRefreshSession,
  revokeUserSessions,
};
