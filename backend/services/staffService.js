const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const {
  ContactConflictError,
  syncOwnerContacts,
} = require("./contactRegistryService");
const { assertStrongPassword } = require("./passwordService");
const { revokeUserSessions } = require("./refreshSessionService");

const safeStaff = (staff) => {
  const value = staff.toObject ? staff.toObject() : { ...staff };
  delete value.password;
  delete value.passwordResetCode;
  delete value.passwordResetExpires;
  delete value.passwordResetVerified;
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

const createStaff = async ({
  name,
  email,
  password,
  specialtyIds,
  createdByUserId,
}) => {
  assertStrongPassword(password);
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!name?.trim() || !normalizedEmail) {
    throw staffError("VALIDATION_ERROR", "Name and email are required");
  }
  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) throw staffError("STAFF_EMAIL_EXISTS", "Staff email already exists");
  const existingDoctor = await Doctor.findOne({
    $or: [{ email: normalizedEmail }, { emailNormalized: normalizedEmail }],
  }).select("_id");
  if (existingDoctor) throw staffError("STAFF_EMAIL_EXISTS", "Staff email already exists");

  const resolvedSpecialtyIds = await resolveStaffSpecialties(specialtyIds);
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const [staff] = await User.create([{
      name: name.trim(),
      email: normalizedEmail,
      password: await bcrypt.hash(password, 10),
      roles: ["staff"],
      specialtyIds: resolvedSpecialtyIds,
      isActive: true,
      emailVerified: true,
      createdByUserId,
      isAdmin: false,
      legacyIsAdmin: false,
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
    if (error instanceof ContactConflictError || error.code === 11000) {
      throw staffError("STAFF_EMAIL_EXISTS", "Staff email already exists");
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

const listStaff = async () => {
  const staff = await User.find({ roles: "staff" })
    .select("-password -passwordResetCode -passwordResetExpires -passwordResetVerified")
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
  assertStrongPassword(newPassword);
  const staff = await User.findOne({ _id: staffId, roles: "staff" }).select("+password");
  if (!staff) throw staffError("STAFF_NOT_FOUND", "Staff not found");
  staff.password = await bcrypt.hash(newPassword, 10);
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
