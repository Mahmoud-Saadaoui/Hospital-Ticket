const bcrypt = require("bcrypt");

// One password policy for register, self-change, admin set, and (T36) reset.
const BCRYPT_COST = 12;
const MIN_LENGTH = 10;

const sameText = (a, b) =>
  typeof b === "string" &&
  b.trim() !== "" &&
  a.trim().toLowerCase() === b.trim().toLowerCase();

const isPasswordAcceptable = (password, { email, username } = {}) =>
  typeof password === "string" &&
  password.length >= MIN_LENGTH &&
  !/^\d+$/.test(password) &&
  !sameText(password, email) &&
  !sameText(password, username);

const assertPasswordPolicy = (password, context) => {
  if (!isPasswordAcceptable(password, context)) {
    const error = new Error("Password does not meet the strength requirements");
    error.code = "WEAK_PASSWORD";
    throw error;
  }
};

const hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST);

module.exports = {
  BCRYPT_COST,
  MIN_LENGTH,
  isPasswordAcceptable,
  assertPasswordPolicy,
  hashPassword,
};
