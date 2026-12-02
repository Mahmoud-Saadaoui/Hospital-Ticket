const mongoose = require("mongoose");

const localizedNameSchema = new mongoose.Schema(
  {
    fr: { type: String, required: true, trim: true },
    en: { type: String, required: true, trim: true },
    ar: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const specialtySchema = new mongoose.Schema(
  {
    name: { type: localizedNameSchema, required: true },
    key: { type: String, required: true, trim: true, lowercase: true, unique: true },
    active: { type: Boolean, default: true, index: true },
    displayOrder: { type: Number, default: 0, index: true },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

specialtySchema.index({ active: 1, displayOrder: 1 });

module.exports = mongoose.model("Specialty", specialtySchema);
