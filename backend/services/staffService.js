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

const resolveStaffSpecialties = async (specialtyIds) => {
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

const createStaff = async ({
  name,
  username,
  email,
  password,
  specialtyIds,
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

  const resolvedSpecialtyIds = await resolveStaffSpecialties(specialtyIds);
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const [staff] = await User.create([{
      name: name.trim(),
      username: normalizedUsername,
      email: normalizedEmail,
      password: await hashPassword(password),
      roles: ["staff"],
      specialtyIds: resolvedSpecialtyIds,
      isActive: true,
      emailVerified: true,
      createdByUserId,
    }], { session });
    await syncOwnerContacts({
      ownerType: "User",
      ownerId: staff._id,
      email: staff.email,
      includePhone: false,
      session,
    });
    await session.commitTransaction();
    return safeStaff(staff);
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

const listStaff = async () => {
  const staff = await User.find({ roles: "staff" })
    .select("-password")
    .populate("specialtyIds", "name key active")
    .sort({ name: 1 });
  return staff.map(safeStaff);
};

const updateStaff = async (staffId, { name, specialtyIds }) => {
  const staff = await User.findOne({ _id: staffId, roles: "staff" });
  if (!staff) throw staffError("STAFF_NOT_FOUND", "Staff not found");
  const resolvedSpecialtyIds = await resolveStaffSpecialties(specialtyIds);
  if (typeof name === "string" && name.trim()) staff.name = name.trim();
  staff.specialtyIds = resolvedSpecialtyIds;
  await staff.save();
  return safeStaff(staff);
};

const setStaffActive = async (staffId, isActive) => {
  const staff = await User.findOneAndUpdate(
    { _id: staffId, roles: "staff" },
    { $set: { isActive: Boolean(isActive) } },
    { new: true, runValidators: true }
  );
  if (!staff) throw staffError("STAFF_NOT_FOUND", "Staff not found");
  if (!isActive) await revokeUserSessions(staff._id, "staff_deactivated");
  return safeStaff(staff);
};

const setStaffPassword = async (staffId, newPassword) => {
  const staff = await User.findOne({ _id: staffId, roles: "staff" }).select("+password");
  if (!staff) throw staffError("STAFF_NOT_FOUND", "Staff not found");
  assertPasswordPolicy(newPassword, { email: staff.email, username: staff.username });
  staff.password = await hashPassword(newPassword);
  await staff.save();
  await revokeUserSessions(staff._id, "password_reset");
  return safeStaff(staff);
};

module.exports = {
  createStaff,
  listStaff,
  updateStaff,
  setStaffActive,
  setStaffPassword,
  resolveStaffSpecialties,
  safeStaff,
};
