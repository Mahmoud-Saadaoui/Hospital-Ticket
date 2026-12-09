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
    specialtyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Specialty",
      required: true,
      index: true,
    },
    // Optional directory contact. Uniqueness is enforced by ContactRegistry and
    // by the partial unique indexes below (only when the value is present).
    email: {
      type: String,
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
      trim: true,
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
    // T30 (D7): when the doctor works, as clinic-local intervals. Several
    // intervals per weekday are allowed. Empty means no bookable slots.
    weeklySchedule: {
      type: [
        {
          _id: false,
          weekday: { type: Number, min: 0, max: 6, required: true },
          start: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
          end: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
        },
      ],
      default: [],
    },
    // Override of ClinicConfig.defaultSlotDurationMinutes; null = clinic default.
    slotDurationMinutes: { type: Number, default: null },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

doctorSchema.index(
  { email: 1 },
  {
    name: "doctor_email_unique_when_present",
    unique: true,
    partialFilterExpression: { email: { $type: "string" } },
  }
);
doctorSchema.index(
  { phone: 1 },
  {
    name: "doctor_phone_unique_when_present",
    unique: true,
    partialFilterExpression: { phone: { $type: "string" } },
  }
);

doctorSchema.pre("validate", function normalizeContacts(next) {
  applyNormalizedContactFields(this);
  next();
});

registerContactUpdateHooks(doctorSchema);

module.exports = mongoose.model("Doctor", doctorSchema);
