const jwt = require("jsonwebtoken");
const { fail } = require("../utils/apiError");
const { logger } = require("../utils/logger");
const {
  loadCurrentUser,
  resolveUserRoles,
} = require("../services/scopeService");

const verifyJWT = (req, res, next) => {
  //get auth
  const authHeader = req.headers.authorization || req.headers.Authorization;

  //cheack if you  have token
  if (!authHeader?.startsWith("Bearer ")) {
    return fail(res, 401, "Unauthorized", "UNAUTHORIZED");
  }
  // if your token right
  const token = authHeader.split(" ")[1];
  jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
    if (err) {
      logger.warn("access token rejected", { error: { name: err.name } });
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    if (
      !decoded?.userInfo?.id
    ) {
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    loadCurrentUser(decoded.userInfo.id)
      .then((user) => {
        if (!user) return fail(res, 401, "Unauthorized", "UNAUTHORIZED");
        req.user = user;
        req.userId = user._id; //to access id from any next middleware
        req.roles = resolveUserRoles(user);
        next();
      })
      .catch(next);
  });
};

module.exports = verifyJWT;
