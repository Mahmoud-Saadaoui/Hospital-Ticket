const Doctor = require("../models/Doctor");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const { normalizePhone } = require("../utils/normalizePhone");
const { DEFAULT_PHONE_COUNTRY } = require("./identityService");

// A doctor's phone belongs to that doctor alone: no account or patient profile
// may use it, and a doctor may not take a number a person already uses. This
// stops a mistyped patient number from landing on a doctor (and the reverse).
// Patients may still share a number between them (families, walk-ins).
class PhoneInUseError extends Error {
  constructor() {
    super("This phone number is already used by someone else");
    this.name = "PhoneInUseError";
    this.code = "PHONE_IN_USE";
    this.status = 409;
  }
}

const toE164 = (phone) =>
  typeof phone === "string" ? normalizePhone(phone, DEFAULT_PHONE_COUNTRY) : null;

const byPhone = (normalized) => ({
  $or: [{ phoneNormalized: normalized }, { phone: normalized }],
});

// Before saving a doctor's phone.
const assertPhoneFreeForDoctor = async (phone, { session = null } = {}) => {
  const normalized = toE164(phone);
  if (!normalized) return;
  const [user, profile] = await Promise.all([
    User.exists(byPhone(normalized)).session(session),
    PatientProfile.exists(byPhone(normalized)).session(session),
  ]);
  if (user || profile) throw new PhoneInUseError();
};

// Before saving the phone of an account or a patient profile.
const assertPhoneNotDoctors = async (phone, { session = null } = {}) => {
  const normalized = toE164(phone);
  if (!normalized) return;
  if (await Doctor.exists(byPhone(normalized)).session(session)) {
    throw new PhoneInUseError();
  }
};

module.exports = { PhoneInUseError, assertPhoneFreeForDoctor, assertPhoneNotDoctors };
