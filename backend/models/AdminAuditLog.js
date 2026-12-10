const mongoose = require("mongoose");

// Who changed which account, setting, or schedule (D13). `meta` holds IDs,
// field names, and flags only: never passwords, tokens, or contact values.
const adminAuditLogSchema = new mongoose.Schema(
  {
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    action: { type: String, required: true, trim: true },
    targetType: {
      type: String,
      enum: ["User", "Doctor", "Specialty", "ClinicConfig", "ClinicClosure", "PatientProfile"],
      required: true,
    },
    targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
    at: { type: Date, default: Date.now },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { versionKey: false, minimize: false }
);

adminAuditLogSchema.index({ at: -1, _id: -1 });
adminAuditLogSchema.index({ actorUserId: 1, at: -1 });
adminAuditLogSchema.index({ action: 1, at: -1 });

module.exports = mongoose.model("AdminAuditLog", adminAuditLogSchema);
