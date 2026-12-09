const User = require("../models/User");
const ClinicConfig = require("../models/ClinicConfig");

const loadCurrentUser = async (userId) => {
  const user = await User.findById(userId);
  if (!user || user.isActive === false) return null;
  return user;
};

// Roles come only from `user.roles`. A user without roles is a patient.
const resolveUserRoles = (user) =>
  Array.isArray(user?.roles) && user.roles.length ? [...user.roles] : ["patient"];

const resolveUserScope = async (user) => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" }).lean();
  const roles = resolveUserRoles(user);
  const specialtyIds = (user?.specialtyIds || []).map(String);
  const allSpecialties =
    roles.includes("admin") ||
    config?.specialtyMode === "single" ||
    (roles.includes("staff") && user?.allSpecialties === true);

  return {
    roles,
    specialtyIds,
    specialtyMode: config?.specialtyMode || "single",
    allSpecialties,
    canAccessSpecialty(specialtyId) {
      return allSpecialties || specialtyIds.includes(String(specialtyId));
    },
  };
};

module.exports = { loadCurrentUser, resolveUserRoles, resolveUserScope };
