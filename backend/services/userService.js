const User = require("../models/User");
const { revokeUserSessions } = require("./refreshSessionService");
const { resolveUserRoles } = require("./scopeService");
const { normalizePhone } = require("../utils/normalizePhone");
const { DEFAULT_PHONE_COUNTRY } = require("./identityService");
const { assertPhoneNotDoctors } = require("./phoneOwnershipService");
const { assertNotSelf, withLastAdminGuard } = require("./adminService");
const { recordAdminAction } = require("./auditService");
const { getPrivacyPolicyVersion } = require("./clinicConfigService");

const OWN_PROFILE_FIELDS = ["name", "phone"];

const validationError = (message) => {
  const error = new Error(message);
  error.code = "VALIDATION_ERROR";
  return error;
};

const toOwnProfile = (user) => ({
  id: String(user._id),
  name: user.name,
  username: user.username || null,
  email: user.email || null,
  phone: user.phone || "",
  roles: resolveUserRoles(user),
  // T43: picks password or Google re-authentication before account deletion.
  hasPassword: Boolean(user.password),
});

const getOwnProfile = async (userId) => {
  const user = await User.findById(userId).select("+password");
  if (!user) {
    const error = new Error("User not found");
    error.code = "USER_NOT_FOUND";
    throw error;
  }
  return toOwnProfile(user);
};

/**
 * Edits only the caller's name and phone. Any other field (email, password,
 * roles, photo...) is rejected so this endpoint can never escalate or
 * change credentials.
 */
const updateOwnProfile = async (userId, body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw validationError("Invalid body");
  }
  const keys = Object.keys(body);
  if (!keys.length) throw validationError("Nothing to update");
  const unknown = keys.filter((key) => !OWN_PROFILE_FIELDS.includes(key));
  if (unknown.length) throw validationError(`Unknown fields: ${unknown.join(", ")}`);

  const update = {};
  if ("name" in body) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      throw validationError("Invalid name");
    }
    update.name = body.name.trim();
  }
  if ("phone" in body) {
    const normalized = normalizePhone(body.phone, DEFAULT_PHONE_COUNTRY);
    if (!normalized) throw validationError("Invalid phone");
    await assertPhoneNotDoctors(normalized);
    update.phone = normalized;
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: update },
    { returnDocument: "after", runValidators: true }
  ).select("+password");
  if (!user) {
    const error = new Error("User not found");
    error.code = "USER_NOT_FOUND";
    throw error;
  }
  return toOwnProfile(user);
};

// T42: records that the caller accepted the policy version they were shown.
// A version that is no longer current is refused, so nobody accepts a text
// they did not see.
const acceptPrivacyPolicy = async (userId, body) => {
  const version = body?.version;
  if (!Number.isInteger(version) || version < 1) throw validationError("Invalid version");
  const current = await getPrivacyPolicyVersion();
  if (version !== current) {
    const error = new Error("The privacy policy has changed; read the new version");
    error.code = "POLICY_VERSION_CHANGED";
    throw error;
  }
  const consent = { version, acceptedAt: new Date() };
  const user = await User.findByIdAndUpdate(userId, { $set: { consent } }, { returnDocument: "after" });
  if (!user) {
    const error = new Error("User not found");
    error.code = "USER_NOT_FOUND";
    throw error;
  }
  return { consent: { version: user.consent.version, acceptedAt: user.consent.acceptedAt } };
};

// Generic deactivation (DELETE /users/:id). Admin targets go through the
// last-admin guard so this route cannot bypass it (D3).
const deactivateUser = async (userId, { actorId } = {}) => {
  assertNotSelf(actorId, userId);
  const deactivate = () => User.findOneAndUpdate(
    { _id: userId },
    { $set: { isActive: false } }
  );
  const target = await User.findById(userId).select("roles");
  if (!target) {
    const error = new Error("User not found");
    error.code = "USER_NOT_FOUND";
    throw error;
  }
  if (resolveUserRoles(target).includes("admin")) {
    await withLastAdminGuard(deactivate, (previous) =>
      User.updateOne({ _id: userId }, { $set: { isActive: previous.isActive } })
    );
  } else {
    await deactivate();
  }
  await revokeUserSessions(userId, "account_deactivated");
  await recordAdminAction({
    actorUserId: actorId,
    action: "user.deactivate",
    targetType: "User",
    targetId: userId,
  });
  const safeUser = (await User.findById(userId)).toObject();
  delete safeUser.password;
  return safeUser;
};

module.exports = { acceptPrivacyPolicy, deactivateUser, getOwnProfile, updateOwnProfile };
