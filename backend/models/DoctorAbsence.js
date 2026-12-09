const mongoose = require("mongoose");

// T30 (D7): days a doctor does not work (leave, training...). startDate and
// endDate are clinic-local date keys "YYYY-MM-DD", inclusive, start <= end.
const doctorAbsenceSchema = new mongoose.Schema(
  {
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true },
    startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    endDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    reason: { type: String, trim: true, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

doctorAbsenceSchema.index({ doctorId: 1, startDate: 1, endDate: 1 });

module.exports = mongoose.model("DoctorAbsence", doctorAbsenceSchema);
