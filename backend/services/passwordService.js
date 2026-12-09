const bcrypt = require("bcrypt");
const User = require("../models/User");
const {
  assertPasswordPolicy,
  hashPassword,
} = require("./passwordPolicy");

const changeUserPassword = async (userId, currentPassword, newPassword) => {
  const user = await User.findById(userId).select("+password");
  if (!user?.password) {
    const error = new Error("Password is not set");
    error.code = "PASSWORD_NOT_SET";
    throw error;
  }
  if (
    typeof currentPassword !== "string" ||
    !(await bcrypt.compare(currentPassword, user.password))
  ) {
    const error = new Error("Current password is invalid");
    error.code = "CURRENT_PASSWORD_INVALID";
    throw error;
  }
  assertPasswordPolicy(newPassword, { email: user.email, username: user.username });
  user.password = await hashPassword(newPassword);
  await user.save();
  const safeUser = user.toObject();
  delete safeUser.password;
  return safeUser;
};

module.exports = {
  changeUserPassword,
};
