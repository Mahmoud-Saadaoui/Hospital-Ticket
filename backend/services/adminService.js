const User = require("../models/User");
const {
  createPrivilegedUser,
  resolveStaffSpecialties,
  safeStaff,
  staffError,
} = require("./staffService");
const { assertPasswordPolicy, hashPassword } = require("./passwordPolicy");
const { revokeUserSessions } = require("./refreshSessionService");
const { recordAdminAction } = require("./auditService");

const audit = (actorId, action, targetId, meta) =>
  recordAdminAction({ actorUserId: actorId, action, targetType: "User", targetId, meta });

// Several admins are allowed; the last active one can never be removed (D3).

const assertNotSelf = (actorId, targetId) => {
  if (actorId && String(actorId) === String(targetId)) {
    throw staffError("CANNOT_TARGET_SELF", "You cannot do this to your own account");
  }
};

const countActiveAdmins = () => User.countDocuments({ roles: "admin", isActive: true });

/**
 * Applies a change that may remove an active admin, then checks that one
 * remains. Writing first and checking after is safe against two admins
 * removing each other at once: the later check sees both writes and reverts.
 */
const withLastAdminGuard = async (apply, revert) => {
  const previous = await apply();
  if (!previous) throw staffError("ADMIN_NOT_FOUND", "Admin not found");
  if ((await countActiveAdmins()) === 0) {
    await revert(previous);
    throw staffError("LAST_ADMIN", "At least one active admin is required");
  }
  return previous;
};

const findAdmin = async (adminId) => {
  const admin = await User.findOne({ _id: adminId, roles: "admin" });
  if (!admin) throw staffError("ADMIN_NOT_FOUND", "Admin not found");
  return admin;
};

const listAdmins = async () => {
  const admins = await User.find({ roles: "admin" }).select("-password").sort({ name: 1 });
  return admins.map(safeStaff);
};

const createAdmin = ({ name, username, email, password, createdByUserId }) =>
  createPrivilegedUser({ role: "admin", name, username, email, password, createdByUserId });

const updateAdmin = async (adminId, { name } = {}, { actorId = null } = {}) => {
  if (typeof name !== "string" || !name.trim()) {
    throw staffError("VALIDATION_ERROR", "Name is required");
  }
  const admin = await findAdmin(adminId);
  admin.name = name.trim();
  await admin.save();
  await audit(actorId, "admin.update", admin._id, { fields: ["name"] });
  return safeStaff(admin);
};

const activateAdmin = async (adminId, { actorId = null } = {}) => {
  const admin = await User.findOneAndUpdate(
    { _id: adminId, roles: "admin" },
    { $set: { isActive: true } },
    { returnDocument: "after", runValidators: true }
  );
  if (!admin) throw staffError("ADMIN_NOT_FOUND", "Admin not found");
  await audit(actorId, "admin.activate", admin._id);
  return safeStaff(admin);
};

const deactivateAdmin = async (adminId, { actorId } = {}) => {
  assertNotSelf(actorId, adminId);
  await withLastAdminGuard(
    () => User.findOneAndUpdate(
      { _id: adminId, roles: "admin" },
      { $set: { isActive: false } }
    ),
    (previous) => User.updateOne(
      { _id: adminId },
      { $set: { isActive: previous.isActive } }
    )
  );
  await revokeUserSessions(adminId, "admin_deactivated");
  await audit(actorId, "admin.deactivate", adminId);
  return safeStaff(await User.findById(adminId));
};

// Demoting turns the admin into staff; in `multi` mode they need specialties.
const demoteAdmin = async (adminId, { actorId, specialtyIds } = {}) => {
  assertNotSelf(actorId, adminId);
  await findAdmin(adminId);
  const resolvedSpecialtyIds = await resolveStaffSpecialties(specialtyIds);
  await withLastAdminGuard(
    () => User.findOneAndUpdate(
      { _id: adminId, roles: "admin" },
      { $set: { roles: ["staff"], specialtyIds: resolvedSpecialtyIds, allSpecialties: false } }
    ),
    (previous) => User.updateOne(
      { _id: adminId },
      {
        $set: {
          roles: previous.roles,
          specialtyIds: previous.specialtyIds,
          allSpecialties: previous.allSpecialties === true,
        },
      }
    )
  );
  await revokeUserSessions(adminId, "admin_demoted");
  await audit(actorId, "admin.demote", adminId, {
    roles: ["staff"],
    specialtyIds: resolvedSpecialtyIds,
  });
  return safeStaff(await User.findById(adminId));
};

// Admins change their own password with the current one (/auth/password/change).
const setAdminPassword = async (adminId, newPassword, { actorId } = {}) => {
  assertNotSelf(actorId, adminId);
  const admin = await User.findOne({ _id: adminId, roles: "admin" }).select("+password");
  if (!admin) throw staffError("ADMIN_NOT_FOUND", "Admin not found");
  assertPasswordPolicy(newPassword, { email: admin.email, username: admin.username });
  admin.password = await hashPassword(newPassword);
  await admin.save();
  await revokeUserSessions(admin._id, "password_reset");
  await audit(actorId, "admin.password_reset", admin._id);
  return safeStaff(admin);
};

module.exports = {
  listAdmins,
  createAdmin,
  updateAdmin,
  activateAdmin,
  deactivateAdmin,
  demoteAdmin,
  setAdminPassword,
  withLastAdminGuard,
  assertNotSelf,
};
