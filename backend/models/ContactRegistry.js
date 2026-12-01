const mongoose = require("mongoose");

const contactRegistrySchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      enum: ["email", "phone"],
      required: true,
    },
    normalizedValue: {
      type: String,
      required: true,
      trim: true,
    },
    ownerType: {
      type: String,
      enum: ["User", "Doctor", "Staff"],
      required: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    verified: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

contactRegistrySchema.index(
  { kind: 1, normalizedValue: 1 },
  { unique: true }
);
contactRegistrySchema.index(
  { ownerType: 1, ownerId: 1, kind: 1 },
  { unique: false }
);

module.exports = mongoose.model("ContactRegistry", contactRegistrySchema);
