const mongoose = require("mongoose");

// T33 (PLAN §5, hard guarantee 2): one document per doctor and clinic-local
// day. Every booking transaction bumps `version` before it checks availability,
// so two bookings for the same doctor and day write-conflict and the loser
// retries against the winner's committed appointment.
const doctorDayLockSchema = new mongoose.Schema(
  {
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true },
    dateKey: { type: String, required: true },
    version: { type: Number, default: 0 },
  },
  { versionKey: false }
);

doctorDayLockSchema.index({ doctorId: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.model("DoctorDayLock", doctorDayLockSchema);
