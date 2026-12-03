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

module.exports = { isStrongPassword, assertStrongPassword };
