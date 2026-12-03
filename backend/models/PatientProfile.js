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
    profilePhoto: {
      type: Object,
      default: { url: "", publicId: null },
    },
    source: { type: String, enum: ["online", "walk_in"], default: "online" },
    claimedAt: { type: Date, default: null },
    claimedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    claimMethod: { type: String, default: null },
    duplicateReviewStatus: { type: String, default: "unreviewed" },
  },
  { timestamps: true }
);

patientProfileSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { userId: { $type: "objectId" } } }
);
patientProfileSchema.index({ phoneNormalized: 1 });
patientProfileSchema.index({ normalizedName: 1 });

patientProfileSchema.pre("validate", function normalizeProfile(next) {
  this.normalizedName = `${this.firstName} ${this.lastName || ""}`
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (this.phone) {
    const normalized = normalizePhone(this.phone);
    this.phoneNormalized = normalized || this.phone.trim();
  }
  if (this.email) this.email = this.email.trim().toLowerCase();
  next();
});

module.exports = mongoose.model("PatientProfile", patientProfileSchema);
