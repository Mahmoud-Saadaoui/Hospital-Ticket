const User = require("../models/User");
const { revokeUserSessions } = require("./refreshSessionService");

const deactivateUser = async (userId) => {
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { isActive: false } },
    { new: true, runValidators: true }
  );
  if (!user) {
    const error = new Error("User not found");
    error.code = "USER_NOT_FOUND";
    throw error;
  }
  await revokeUserSessions(user._id, "account_deactivated");
  const safeUser = user.toObject();
  delete safeUser.password;
  delete safeUser.passwordResetCode;
  delete safeUser.passwordResetExpires;
  delete safeUser.passwordResetVerified;
  return safeUser;
};

module.exports = { deactivateUser };
