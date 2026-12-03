const { fail } = require("../utils/apiError");
const {
  loadCurrentUser,
  resolveUserRoles,
} = require("../services/scopeService");

const requireRole = (...requiredRoles) => {
  const roles = requiredRoles.flat();
  return async (req, res, next) => {
    try {
      let user = req.user;
      if (!user && req.userId) {
        user = await loadCurrentUser(req.userId);
        req.user = user;
      }
      const currentRoles = req.roles || resolveUserRoles(user);
      if (!user || user.isActive === false) {
        return fail(res, 401, "Unauthorized", "UNAUTHORIZED");
      }
      if (!roles.some((role) => currentRoles.includes(role))) {
        return fail(res, 403, "Forbidden", "FORBIDDEN");
      }
      req.roles = currentRoles;
      next();
    } catch (error) {
      next(error);
    }
  };
};

module.exports = requireRole;
