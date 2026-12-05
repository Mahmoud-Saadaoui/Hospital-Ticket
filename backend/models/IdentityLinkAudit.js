const mongoose = require("mongoose");

const identityLinkAuditSchema = new mongoose.Schema(
  {
    patientProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PatientProfile",
      required: true,
      index: true,
    },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    method: { type: String, enum: ["in_person"], required: true },
    attestationProvided: { type: Boolean, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("IdentityLinkAudit", identityLinkAuditSchema);
