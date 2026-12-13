const mongoose = require("mongoose");
const { normalizePhone } = require("../utils/normalizePhone");

const patientProfileSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, default: "", trim: true },
    normalizedName: { type: String, required: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    phone: { type: String, default: null, trim: true },
    phoneNormalized: { type: String, default: null, trim: true },
    phoneVerified: { type: Boolean, default: false },
    email: { type: String, default: null, trim: true, lowercase: true },
    emailVerified: { type: Boolean, default: false },
    source: { type: String, enum: ["online", "walk_in"], default: "online" },
    claimedAt: { type: Date, default: null },
    claimedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    claimMethod: { type: String, default: null },
    // T56: the account profile this walk-in profile's appointments moved to.
    mergedInto: { type: mongoose.Schema.Types.ObjectId, ref: "PatientProfile", default: null },
    // T56: accounts that answered "No" to "Is this you?".
    claimDeclinedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    duplicateReviewStatus: { type: String, default: "unreviewed" },
    // T43: set when the profile was anonymized; it then names nobody.
    anonymizedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

patientProfileSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { userId: { $type: "objectId" } } }
);
patientProfileSchema.index({ phoneNormalized: 1 });
patientProfileSchema.index({ normalizedName: 1 });
patientProfileSchema.index({ email: 1 });

patientProfileSchema.pre("validate", function normalizeProfile() {
  this.normalizedName = `${this.firstName} ${this.lastName || ""}`
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (this.phone) {
    const normalized = normalizePhone(this.phone);
    this.phoneNormalized = normalized || this.phone.trim();
  }
  if (this.email) this.email = this.email.trim().toLowerCase();
});

module.exports = mongoose.model("PatientProfile", patientProfileSchema);
