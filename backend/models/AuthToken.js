const mongoose = require("mongoose");

// One-time tokens sent by email (T35 verification, T36 password reset, T56
// account invite). Only the SHA-256 hash is stored; the raw token exists only
// in the email.
const authTokenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      // T56: an invite has no account yet, only the walk-in profile.
      required() {
        return this.purpose !== "account_invite";
      },
      default: null,
    },
    patientProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PatientProfile",
      required() {
        return this.purpose === "account_invite";
      },
      default: null,
    },
    purpose: {
      type: String,
      enum: ["email_verify", "password_reset", "account_invite"],
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Resend cooldown and daily cap look up a user's recent tokens.
authTokenSchema.index({ userId: 1, purpose: 1, createdAt: -1 });
// MongoDB deletes each token once expiresAt has passed.
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("AuthToken", authTokenSchema);
