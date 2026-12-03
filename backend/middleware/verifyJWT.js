const jwt = require("jsonwebtoken");
const { fail } = require("../utils/apiError");
const { loadCurrentUser } = require("../services/scopeService");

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
      console.error("JWT Error:", err.name, err.message);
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
         req.roles = user.roles?.length
           ? user.roles
           : user.isAdmin === true
             ? ["admin"]
             : ["patient"];
         req.isAdmin = req.roles.includes("admin");
         next();
       })
       .catch(next);
  });
};

module.exports = verifyJWT;
