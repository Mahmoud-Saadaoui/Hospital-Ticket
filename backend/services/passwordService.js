const isStrongPassword = (password) =>
  typeof password === "string" &&
  password.length >= 8 &&
  /[a-z]/.test(password) &&
  /[A-Z]/.test(password) &&
  /\d/.test(password);

const assertStrongPassword = (password) => {
  if (!isStrongPassword(password)) {
    const error = new Error("Password does not meet the strength requirements");
    error.code = "WEAK_PASSWORD";
    throw error;
  }
};

const changeUserPassword = async (userId, currentPassword, newPassword) => {
  assertStrongPassword(newPassword);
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
  user.password = await bcrypt.hash(newPassword, 10);
  await user.save();
  const safeUser = user.toObject();
  delete safeUser.password;
  return safeUser;
};

module.exports = {
  isStrongPassword,
  assertStrongPassword,
  changeUserPassword,
};
const bcrypt = require("bcrypt");
const User = require("../models/User");
