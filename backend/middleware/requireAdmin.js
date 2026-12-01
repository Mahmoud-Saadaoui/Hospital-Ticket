const { fail } = require("../utils/apiError");

const requireAdmin = (req, res, next) => {
  if (req.isAdmin !== true) {
    return fail(res, 403, "Forbidden", "FORBIDDEN");
  }

  next();
};

module.exports = requireAdmin;
