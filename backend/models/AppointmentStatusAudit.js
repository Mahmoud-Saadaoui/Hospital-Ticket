const mongoose = require("mongoose");

const appointmentStatusAuditSchema = new mongoose.Schema(
  {
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Appointment",
      required: true,
      index: true,
    },
    fromStatus: { type: String, required: true },
    toStatus: { type: String, required: true },
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reason: { type: String, default: null, trim: true },
    source: {
      type: String,
      enum: ["api", "scan", "cron", "migration"],
      required: true,
    },
  },
  { timestamps: true }
);

appointmentStatusAuditSchema.index({ appointmentId: 1, createdAt: -1 });

module.exports = mongoose.model(
  "AppointmentStatusAudit",
  appointmentStatusAuditSchema
);
