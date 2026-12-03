const User = require("../models/User");
const ClinicConfig = require("../models/ClinicConfig");

const loadCurrentUser = async (userId) => {
  const user = await User.findById(userId);
  if (!user || user.isActive === false) return null;
  return user;
};

const resolveUserScope = async (user) => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" }).lean();
  const roles = Array.isArray(user?.roles) && user.roles.length
    ? user.roles
    : user?.isAdmin === true
      ? ["admin"]
      : ["patient"];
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

module.exports = { loadCurrentUser, resolveUserScope };
