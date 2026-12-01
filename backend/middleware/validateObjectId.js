const mongoose = require("mongoose");
const { fail } = require("../utils/apiError");

module.exports = (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return fail(res, 400, "Invalid identifier", "INVALID_ID");
  }
  next();
};
