const mongoose = require("mongoose");

const refreshSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    expiresAt: { type: Date, required: true },
    lastUsedAt: { type: Date, default: null },
    // Set when this token was exchanged on /auth/refresh: the session that replaced it.
    replacedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RefreshSession",
      default: null,
    },
    revokedAt: { type: Date, default: null, index: true },
    revokedReason: {
      type: String,
      enum: [
        "logout",
        "staff_deactivated",
        "password_reset",
        "account_deactivated",
        "expired",
        "rotated",
        "reuse_detected",
        "account_deleted",
      ],
      default: null,
    },
  },
  { timestamps: true }
);

// MongoDB deletes each session document once expiresAt has passed.
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("RefreshSession", refreshSessionSchema);
