const mongoose = require("mongoose");

// T28: a day the whole clinic is closed (holiday, exceptional closure).
// dateKey is a clinic-local date "YYYY-MM-DD", never a UTC instant.
const clinicClosureSchema = new mongoose.Schema(
  {
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    label: { type: String, trim: true, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

clinicClosureSchema.index({ dateKey: 1 }, { unique: true });

module.exports = mongoose.model("ClinicClosure", clinicClosureSchema);
