const User = require("../models/User");
const ClinicConfig = require("../models/ClinicConfig");

const loadCurrentUser = async (userId) => {
  const user = await User.findById(userId);
  if (!user || user.isActive === false) return null;
  return user;
};

const resolveUserRoles = (user) => {
  const roles = Array.isArray(user?.roles) ? [...user.roles] : [];
  if (user?.isAdmin === true && !roles.includes("admin")) {
    roles.push("admin");
  }
  return roles.length ? roles : ["patient"];
};

const resolveUserScope = async (user) => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" }).lean();
  const roles = resolveUserRoles(user);
  const specialtyIds = (user?.specialtyIds || []).map(String);
  const isAdmin = roles.includes("admin");
  const allSpecialties = isAdmin || config?.specialtyMode === "single";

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
