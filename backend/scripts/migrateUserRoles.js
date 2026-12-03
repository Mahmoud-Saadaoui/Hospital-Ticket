const User = require("../models/User");

const buildRoleMigrationReport = (users) => {
  const mappings = [];
  const ambiguous = [];

  for (const user of users) {
    if (Array.isArray(user.roles) && user.roles.includes("staff")) {
      ambiguous.push({
        userId: String(user._id),
        reason: "Existing staff assignment requires admin scope confirmation",
      });
      continue;
    }
    mappings.push({
      userId: String(user._id),
      roles: user.isAdmin === true ? ["admin"] : ["patient"],
      specialtyIds: [],
    });
  }

  return { mappings, ambiguous };
};

const migrateUserRoles = async ({ dryRun = true } = {}) => {
  if (!dryRun) {
    throw new Error("This migration is dry-run only; no data was changed");
  }
  const users = await User.find().select("_id isAdmin roles specialtyIds").lean();
  return { dryRun: true, ...buildRoleMigrationReport(users) };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply user role migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      note: "No database was connected; no data was changed.",
    }));
  }
}

module.exports = { buildRoleMigrationReport, migrateUserRoles };
