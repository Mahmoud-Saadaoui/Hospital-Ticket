const jwt = require("jsonwebtoken");
const { fail } = require("../utils/apiError");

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
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    if (
      !decoded?.userInfo?.id ||
      typeof decoded.userInfo.isAdmin !== "boolean"
    ) {
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    req.userId = decoded.userInfo.id; //to access id from any next middleware
    req.isAdmin = decoded.userInfo.isAdmin;
    next();
  });
};

module.exports = verifyJWT;
