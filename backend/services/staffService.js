const mongoose = require("mongoose");
const User = require("../models/User");
const { USERNAME_PATTERN } = User;
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const {
  ContactConflictError,
  syncOwnerContacts,
} = require("./contactRegistryService");
const { assertPasswordPolicy, hashPassword } = require("./passwordPolicy");
const { revokeUserSessions } = require("./refreshSessionService");
const { changedFields, recordAdminAction } = require("./auditService");

const safeStaff = (staff) => {
  const value = staff.toObject ? staff.toObject() : { ...staff };
  delete value.password;
  return value;
};

const staffError = (code, message) => {
  const error = new Error(message);
  error.code = code;
  return error;
};

const normalizeAllSpecialties = (value) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") {
    throw staffError("VALIDATION_ERROR", "allSpecialties must be a boolean");
  }
  return value;
};

// Reception staff (D4) keep no specialty list: the flag grants every specialty.
const resolveStaffSpecialties = async (specialtyIds, { allSpecialties = false } = {}) => {
  if (allSpecialties) return [];
  const config = await ClinicConfig.findOne({ singletonKey: "default" });
  const ids = Array.isArray(specialtyIds) ? specialtyIds : [];
  if (config?.specialtyMode === "multi" && ids.length === 0) {
    throw staffError("SCOPE_REQUIRED", "At least one specialty is required");
  }
  if (config?.specialtyMode !== "multi") return [];
  if (ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    throw staffError("SPECIALTY_NOT_FOUND", "Specialty not found");
  }
  const uniqueIds = [...new Set(ids.map(String))];
  const active = await Specialty.find({
    _id: { $in: uniqueIds },
    active: true,
  }).select("_id");
  if (active.length !== uniqueIds.length) {
    throw staffError("SPECIALTY_NOT_FOUND", "Specialty not found");
  }
  return active.map(({ _id }) => _id);
};

const normalizeUsername = (value) => {
  const username = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!USERNAME_PATTERN.test(username)) {
    throw staffError(
      "INVALID_USERNAME",
      "Username must be 3-32 characters: a-z, 0-9, dot, underscore, or hyphen"
    );
  }
  return username;
};

// Email is optional for staff (D1). Blank means "no email".
const normalizeOptionalEmail = (value) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw staffError("VALIDATION_ERROR", "Email must be a string");
  }
  return value.trim().toLowerCase() || undefined;
};

const assertEmailFree = async (email) => {
  if (!email) return;
  const existingUser = await User.findOne({ email }).select("_id");
  if (existingUser) throw staffError("STAFF_EMAIL_EXISTS", "Staff email already exists");
  const existingDoctor = await Doctor.findOne({
    $or: [{ email }, { emailNormalized: email }],
  }).select("_id");
  if (existingDoctor) throw staffError("STAFF_EMAIL_EXISTS", "Staff email already exists");
};

const duplicateError = (error) =>
  error.code === 11000 && error.keyPattern?.username
    ? staffError("USERNAME_EXISTS", "Username already exists")
    : staffError("STAFF_EMAIL_EXISTS", "Staff email already exists");

// Shared by staff and admin creation (D1, D3). `resolveSpecialties` runs after
// the identity checks, so validation errors keep their original order.
const createPrivilegedUser = async ({
  role,
  name,
  username,
  email,
  password,
  resolveSpecialties = async () => [],
  allSpecialties = false,
  createdByUserId,
}) => {
  if (typeof name !== "string" || !name.trim()) {
    throw staffError("VALIDATION_ERROR", "Name is required");
  }
  const normalizedUsername = normalizeUsername(username);
  const normalizedEmail = normalizeOptionalEmail(email);
  assertPasswordPolicy(password, { email: normalizedEmail, username: normalizedUsername });
  if (await User.exists({ username: normalizedUsername })) {
    throw staffError("USERNAME_EXISTS", "Username already exists");
  }
  await assertEmailFree(normalizedEmail);

  const specialtyIds = await resolveSpecialties();
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const [user] = await User.create([{
      name: name.trim(),
      username: normalizedUsername,
      email: normalizedEmail,
      password: await hashPassword(password),
      roles: [role],
      specialtyIds,
      allSpecialties,
      isActive: true,
      emailVerified: true,
      createdByUserId,
    }], { session });
    await syncOwnerContacts({
      ownerType: "User",
      ownerId: user._id,
      email: user.email,
      includePhone: false,
      session,
    });
    await recordAdminAction({
      actorUserId: createdByUserId,
      action: `${role}.create`,
      targetType: "User",
      targetId: user._id,
      meta: { roles: [role], allSpecialties, specialtyIds },
    }, { session });
    await session.commitTransaction();
    return safeStaff(user);
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    if (error instanceof ContactConflictError) {
      throw staffError("STAFF_EMAIL_EXISTS", "Staff email already exists");
    }
    if (error.code === 11000) throw duplicateError(error);
    throw error;
  } finally {
    await session.endSession();
  }
};

const createStaff = ({ specialtyIds, allSpecialties, ...input }) => {
  const flag = normalizeAllSpecialties(allSpecialties) ?? false;
  return createPrivilegedUser({
    ...input,
    role: "staff",
    allSpecialties: flag,
    resolveSpecialties: () =>
      resolveStaffSpecialties(specialtyIds, { allSpecialties: flag }),
  });
};

const listStaff = async () => {
  const staff = await User.find({ roles: "staff" })
    .select("-password")
    .populate("specialtyIds", "name key active")
    .sort({ name: 1 });
  return staff.map(safeStaff);
};

const STAFF_UPDATE_FIELDS = ["name", "specialtyIds", "allSpecialties"];

const updateStaff = async (staffId, input = {}, { actorId = null } = {}) => {
  const { name, specialtyIds, allSpecialties } = input || {};
  const requestedFlag = normalizeAllSpecialties(allSpecialties);
  const staff = await User.findOne({ _id: staffId, roles: "staff" });
  if (!staff) throw staffError("STAFF_NOT_FOUND", "Staff not found");
  const flag = requestedFlag ?? staff.allSpecialties === true;
  const resolvedSpecialtyIds = await resolveStaffSpecialties(specialtyIds, {
    allSpecialties: flag,
  });
  if (typeof name === "string" && name.trim()) staff.name = name.trim();
  staff.allSpecialties = flag;
  staff.specialtyIds = resolvedSpecialtyIds;
  await staff.save();
  await recordAdminAction({
    actorUserId: actorId,
    action: "staff.update",
    targetType: "User",
    targetId: staff._id,
    meta: { fields: changedFields(input, STAFF_UPDATE_FIELDS) },
  });
  return safeStaff(staff);
};

const setStaffActive = async (staffId, isActive, { actorId = null } = {}) => {
  const staff = await User.findOneAndUpdate(
    { _id: staffId, roles: "staff" },
    { $set: { isActive: Boolean(isActive) } },
    { returnDocument: "after", runValidators: true }
  );
  if (!staff) throw staffError("STAFF_NOT_FOUND", "Staff not found");
  if (!isActive) await revokeUserSessions(staff._id, "staff_deactivated");
  await recordAdminAction({
    actorUserId: actorId,
    action: isActive ? "staff.activate" : "staff.deactivate",
    targetType: "User",
    targetId: staff._id,
  });
  return safeStaff(staff);
};

const setStaffPassword = async (staffId, newPassword, { actorId = null } = {}) => {
  const staff = await User.findOne({ _id: staffId, roles: "staff" }).select("+password");
  if (!staff) throw staffError("STAFF_NOT_FOUND", "Staff not found");
  assertPasswordPolicy(newPassword, { email: staff.email, username: staff.username });
  staff.password = await hashPassword(newPassword);
  await staff.save();
  await revokeUserSessions(staff._id, "password_reset");
  await recordAdminAction({
    actorUserId: actorId,
    action: "staff.password_reset",
    targetType: "User",
    targetId: staff._id,
  });
  return safeStaff(staff);
};

module.exports = {
  createPrivilegedUser,
  createStaff,
  staffError,
  listStaff,
  updateStaff,
  setStaffActive,
  setStaffPassword,
  resolveStaffSpecialties,
  safeStaff,
};
