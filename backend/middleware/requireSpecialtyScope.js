const { fail } = require("../utils/apiError");
const { resolveUserScope } = require("../services/scopeService");

const requireSpecialtyScope = (resolveSpecialtyId) => async (req, res, next) => {
  try {
    const roles = req.roles || req.user?.roles || [];
    if (roles.includes("admin")) return next();
    if (!roles.includes("staff")) {
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }

    const specialtyId = await (resolveSpecialtyId
      ? resolveSpecialtyId(req)
      : req.params.specialtyId || req.query.specialtyId || req.body?.specialtyId);
    if (!specialtyId) {
      return fail(res, 403, "Specialty scope is required", "SCOPE_REQUIRED");
    }

    const scope = await resolveUserScope(req.user);
    if (!scope.canAccessSpecialty(specialtyId)) {
      return fail(res, 403, "Specialty is outside your scope", "SPECIALTY_OUT_OF_SCOPE");
    }
    req.specialtyScope = scope;
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = requireSpecialtyScope;
