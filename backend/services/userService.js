const User = require("../models/User");
const { revokeUserSessions } = require("./refreshSessionService");
const { resolveUserRoles } = require("./scopeService");
const { normalizePhone } = require("../utils/normalizePhone");
const { DEFAULT_PHONE_COUNTRY } = require("./identityService");

const OWN_PROFILE_FIELDS = ["name", "phone"];

const validationError = (message) => {
  const error = new Error(message);
  error.code = "VALIDATION_ERROR";
  return error;
};

const toOwnProfile = (user) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  phone: user.phone || "",
  roles: resolveUserRoles(user),
});

const getOwnProfile = async (userId) => {
  const user = await User.findById(userId);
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
    update.phone = normalized;
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: update },
    { new: true, runValidators: true }
  );
  if (!user) {
    const error = new Error("User not found");
    error.code = "USER_NOT_FOUND";
    throw error;
  }
  return toOwnProfile(user);
};

const deactivateUser = async (userId) => {
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { isActive: false } },
    { new: true, runValidators: true }
  );
  if (!user) {
    const error = new Error("User not found");
    error.code = "USER_NOT_FOUND";
    throw error;
  }
  await revokeUserSessions(user._id, "account_deactivated");
  const safeUser = user.toObject();
  delete safeUser.password;
  delete safeUser.passwordResetCode;
  delete safeUser.passwordResetExpires;
  delete safeUser.passwordResetVerified;
  return safeUser;
};

module.exports = { deactivateUser, getOwnProfile, updateOwnProfile };
