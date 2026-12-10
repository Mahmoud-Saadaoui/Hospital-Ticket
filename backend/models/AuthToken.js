const mongoose = require("mongoose");

// One-time tokens sent by email (T35 verification, T36 password reset).
// Only the SHA-256 hash is stored; the raw token exists only in the email.
const authTokenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    purpose: {
      type: String,
      enum: ["email_verify", "password_reset"],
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
