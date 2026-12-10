const mongoose = require("mongoose");
const {
  DEFAULT_TIMEZONE,
  CLINIC_SLOT_DURATION_MINUTES,
  SLOT_DURATIONS_MINUTES,
  defaultWeeklyHours,
} = require("../config/clinic");
const { isValidTimeZone } = require("../utils/timezone");

const clinicConfigSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      default: "default",
      unique: true,
      immutable: true,
    },
    // Set at install (D8). Changed only through clinicConfigService.setClinicTimezone,
    // which refuses once any appointment exists (TIMEZONE_LOCKED).
    timezone: {
      type: String,
      default: DEFAULT_TIMEZONE,
      validate: { validator: isValidTimeZone, message: "Invalid timezone" },
    },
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
    // T28: one entry per weekday (0 = Sunday), in clinic-local "HH:mm".
    // Validated by clinicConfigService.parseHoursBody (PUT /clinic/hours).
    weeklyHours: {
      type: [
        {
          _id: false,
          weekday: { type: Number, min: 0, max: 6, required: true },
          closed: { type: Boolean, default: false },
          open: { type: String, default: null },
          close: { type: String, default: null },
        },
      ],
      default: defaultWeeklyHours,
    },
    defaultSlotDurationMinutes: {
      type: Number,
      enum: SLOT_DURATIONS_MINUTES,
      default: CLINIC_SLOT_DURATION_MINUTES,
    },
    // Written by the setup command (T25); edited in the admin settings (T26/T27).
    name: {
      fr: { type: String, trim: true, default: "" },
      en: { type: String, trim: true, default: "" },
      ar: { type: String, trim: true, default: "" },
    },
    defaultLanguage: {
      type: String,
      enum: ["fr", "en", "ar"],
      default: "fr",
    },
    // Set once by the setup command; a rerun reports the state and changes nothing.
    setupCompletedAt: { type: Date, default: null },
    // T32: a slot is offered only if it starts at least this long from now.
    minBookingLeadMinutes: { type: Number, default: 0, min: 0 },
    // A patient can cancel their own appointment only this many hours before it.
    cancellationCutoffHours: { type: Number, default: 24, min: 0 },
    // The no-show job marks a booked appointment only this long after its start.
    noShowGraceMinutes: { type: Number, default: 60, min: 0 },
    // T26: branding and contact, edited by the admin (PATCH /clinic/settings).
    logo: {
      url: { type: String, default: "" },
      publicId: { type: String, default: null },
    },
    // The clinic's own public contact, not a person's.
    contact: {
      phone: { type: String, trim: true, default: "" },
      email: { type: String, trim: true, lowercase: true, default: "" },
      address: { type: String, trim: true, default: "" },
    },
    emailSenderName: { type: String, trim: true, default: "" },
    remindersEnabled: { type: Boolean, default: false },
    // T44: patients inactive this long are anonymized and older audit rows
    // purged (jobs/retentionJob.js). The clinic sets its legal value.
    retentionYears: { type: Number, default: 5, min: 1, max: 50 },
    // T42: the privacy notice per language (empty = the shipped template in
    // config/privacyPolicy.js) and its version. Raising the version makes
    // every patient accept again before the next booking.
    privacyPolicy: {
      fr: { type: String, default: "" },
      en: { type: String, default: "" },
      ar: { type: String, default: "" },
      version: { type: Number, default: 1, min: 1 },
    },
  },
  { timestamps: true },
);

// Any write drops the cached config (services/clinicConfigService.js).
const invalidate = () => require("../services/clinicConfigService").invalidateClinicConfigCache();
clinicConfigSchema.post("save", invalidate);
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "deleteOne", "deleteMany", "findOneAndDelete", "replaceOne"]) {
  clinicConfigSchema.post(op, invalidate);
}

module.exports = mongoose.model("ClinicConfig", clinicConfigSchema);
