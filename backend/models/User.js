const mongoose = require("mongoose");
const {
  applyNormalizedContactFields,
  registerContactUpdateHooks,
} = require("../services/identityService");
const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
const PRIVILEGED_ROLES = ["admin", "staff"];
const isPrivileged = (roles) =>
  Array.isArray(roles) && roles.some((role) => PRIVILEGED_ROLES.includes(role));

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    // Staff and admin log in with a username (D1); patients never have one.
    username: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
      match: USERNAME_PATTERN,
    },
    // Required only for patients; staff email is optional (D1).
    email: {
      type: String,
      required() {
        return !isPrivileged(this.roles);
      },
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },
    emailNormalized: {
      type: String,
      trim: true,
      default: null,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    phone: {
      type: String,
      trim: true,
    },
    phoneNormalized: {
      type: String,
      trim: true,
      default: null,
    },
    // Absent for patients who only sign in with Google (T37).
    password: {
      type: String,
      required() {
        return isPrivileged(this.roles);
      },
      select: false,
    },
    roles: {
      type: [{ type: String, enum: ["admin", "staff", "patient"] }],
      default: undefined,
    },
    specialtyIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Specialty",
    }],
    // Reception staff (D4): pass every specialty scope check in multi mode.
    allSpecialties: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    patientProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PatientProfile",
      default: null,
    },
    // T42: the privacy policy version the user accepted, and when.
    consent: {
      type: new mongoose.Schema(
        {
          version: { type: Number, required: true, min: 1 },
          acceptedAt: { type: Date, required: true },
        },
        { _id: false }
      ),
      default: null,
    },
    // T43: set when the account was deleted (anonymized). Never reactivated.
    anonymizedAt: { type: Date, default: null },
    // T44: last time a session was opened or refreshed. The retention job
    // keeps any account used within ClinicConfig.retentionYears.
    lastLoginAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

userSchema.pre("validate", function normalizeContacts(next) {
  applyNormalizedContactFields(this);
  if (!Array.isArray(this.roles) || this.roles.length === 0) {
    this.roles = ["patient"];
  }
  next();
});

registerContactUpdateHooks(userSchema); 

module.exports = mongoose.model("User", userSchema);
module.exports.USERNAME_PATTERN = USERNAME_PATTERN;
module.exports.isPrivileged = isPrivileged;
