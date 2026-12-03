const mongoose = require("mongoose");

const ticketPrintAuditSchema = new mongoose.Schema(
  {
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Appointment",
      required: true,
      index: true,
    },
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    action: { type: String, enum: ["print", "reprint"], required: true },
    reason: { type: String, default: null, trim: true },
    workstation: { type: String, default: null, trim: true },
  },
  { timestamps: true }
);

ticketPrintAuditSchema.index({ appointmentId: 1, createdAt: -1 });

module.exports = mongoose.model("TicketPrintAudit", ticketPrintAuditSchema);
