const mongoose = require("mongoose");
const {
  CLINIC_TIMEZONE,
  CLINIC_OPENING_HOUR,
  CLINIC_CLOSING_HOUR,
  CLINIC_SLOT_DURATION_MINUTES,
} = require("../config/clinic");

const clinicConfigSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      default: "default",
      unique: true,
      immutable: true,
    },
    timezone: { type: String, default: CLINIC_TIMEZONE, immutable: true },
    specialtyMode: {
      type: String,
      enum: ["single", "multi"],
      default: "single",
    },
    defaultSpecialtyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Specialty",
      default: null,
    },
    slotOpeningHour: { type: Number, default: CLINIC_OPENING_HOUR },
    slotClosingHour: { type: Number, default: CLINIC_CLOSING_HOUR },
    slotDurationMinutes: {
      type: Number,
      default: CLINIC_SLOT_DURATION_MINUTES,
    },
    // A patient can cancel their own appointment only this many hours before it.
    cancellationCutoffHours: { type: Number, default: 24, min: 0 },
    // The no-show job marks a booked appointment only this long after its start.
    noShowGraceMinutes: { type: Number, default: 60, min: 0 },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ClinicConfig", clinicConfigSchema);
