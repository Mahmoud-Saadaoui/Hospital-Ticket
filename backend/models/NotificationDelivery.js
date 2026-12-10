const mongoose = require("mongoose");

const notificationDeliverySchema = new mongoose.Schema(
  {
    type: { type: String, required: true, trim: true },
    channel: { type: String, enum: ["email"], required: true },
    recipientUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
    recipientEmail: { type: String, required: true, trim: true, lowercase: true },
    templateKey: { type: String, required: true, trim: true },
    locale: { type: String, enum: ["fr", "en", "ar"], default: "fr" },
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Appointment",
      required: false,
    },
    providerMessageId: { type: String, default: null },
    status: {
      type: String,
      // T40: "skipped" = a retry found the appointment no longer needs it.
      enum: ["pending", "sent", "failed", "skipped"],
      default: "pending",
    },
    attempts: { type: Number, default: 0 },
    lastErrorCode: { type: String, default: null },
    // T40: set while an automatic retry is scheduled; null on a final failure.
    nextAttemptAt: { type: Date, default: null },
    // T40: non-secret render inputs a retry cannot rebuild from the appointment.
    context: {
      category: { type: String, default: null },
    },
  },
  { timestamps: true }
);

notificationDeliverySchema.index({ status: 1, createdAt: 1 });
notificationDeliverySchema.index({ appointmentId: 1, createdAt: -1 });
notificationDeliverySchema.index({ status: 1, nextAttemptAt: 1 });
notificationDeliverySchema.index({ createdAt: 1 });

module.exports = mongoose.model(
  "NotificationDelivery",
  notificationDeliverySchema
);
