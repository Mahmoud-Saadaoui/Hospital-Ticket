const mongoose = require("mongoose");
const {
  applyNormalizedContactFields,
  registerContactUpdateHooks,
} = require("../services/identityService");
const doctorSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    // Kept temporarily for compatibility reads and the read-only migration report.
    specialty: { type: String, trim: true },
    specialtyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Specialty",
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    emailNormalized: {
      type: String,
      trim: true,
      default: null,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    phoneNormalized: {
      type: String,
      trim: true,
      default: null,
    },
    bio: String,
    profilePhoto: {
      type: Object,
      default: {
        url: "",
        publicId: null,
      },
    },
    status: { type: String, enum: ["active", "suspended"], default: "active", index: true },
    suspendedAt: { type: Date, default: null },
    suspensionReason: { type: String, trim: true, default: null },
    patients: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

doctorSchema.pre("validate", function normalizeContacts(next) {
  applyNormalizedContactFields(this);
  next();
});

registerContactUpdateHooks(doctorSchema);

module.exports = mongoose.model("Doctor", doctorSchema);
