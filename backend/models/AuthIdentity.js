const mongoose = require("mongoose");

// T37: an external sign-in (Google) linked to a patient account. The provider's
// stable user id ("sub") is the key; the email is kept only as it was at link time.
const authIdentitySchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      enum: ["google"],
      required: true,
    },
    providerUserId: {
      type: String,
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    emailAtLink: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
  },
  { timestamps: true }
);

authIdentitySchema.index({ provider: 1, providerUserId: 1 }, { unique: true });

module.exports = mongoose.model("AuthIdentity", authIdentitySchema);
