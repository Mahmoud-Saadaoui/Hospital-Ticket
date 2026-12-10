const mongoose = require("mongoose");
const { getClinicDateKey } = require("../utils/timezone");
const { getClinicTimezone } = require("../services/clinicConfigService");
const { CLINIC_SLOT_DURATION_MINUTES } = require("../config/clinic");

const { ObjectId } = mongoose.Schema.Types;
const actorRef = { type: ObjectId, ref: "User", default: null };

// Single source of truth (PLAN §4.4). Barcode images are not stored: they are
// generated on demand from barcodeToken (see services/barcodeService.js).
const appointmentSchema = new mongoose.Schema({
  barcodeToken: { type: String, required: true },
  doctorId: { type: ObjectId, ref: "Doctor", required: true },
  specialtyId: { type: ObjectId, ref: "Specialty", default: null },
  patientProfileId: { type: ObjectId, ref: "PatientProfile", required: true },
  bookedByUserId: actorRef,
  // Slot validity is checked against availability by services/bookingService.js (T33).
  appointmentDateUtc: { type: Date, required: true },
  // Length of the slot when booked; the appointment occupies [start, start + duration).
  durationMinutes: { type: Number, min: 1, default: CLINIC_SLOT_DURATION_MINUTES },
  clinicLocalDateKey: { type: String, required: true },
  status: {
    type: String,
    enum: ["booked", "checked_in", "completed", "cancelled", "no_show"],
    default: "booked",
  },
  occupiesSlot: { type: Boolean, default: true },
  checkedInAt: { type: Date, default: null },
  checkedInBy: actorRef,
  completedAt: { type: Date, default: null },
  completedBy: actorRef,
  cancelledAt: { type: Date, default: null },
  cancelledBy: actorRef,
  cancelReason: { type: String, default: null },
  noShowAt: { type: Date, default: null },
  noShowBy: actorRef,
  followUpOf: { type: ObjectId, ref: "Appointment", default: null },
  // T39: set by the reminder job before it sends, so a reminder goes out once.
  reminderSentAt: { type: Date, default: null },
  source: {
    type: String,
    enum: ["online", "walk_in", "follow_up"],
    default: "online",
  },
}, { timestamps: true });

appointmentSchema.pre("validate", async function deriveAppointmentFields() {
  if (this.appointmentDateUtc) {
    this.clinicLocalDateKey = getClinicDateKey(this.appointmentDateUtc, await getClinicTimezone());
  }
  this.occupiesSlot = ["booked", "checked_in"].includes(this.status);
});

appointmentSchema.index({ barcodeToken: 1 }, { unique: true });
appointmentSchema.index(
  { doctorId: 1, appointmentDateUtc: 1 },
  { unique: true, partialFilterExpression: { occupiesSlot: true } }
);
appointmentSchema.index(
  { patientProfileId: 1, doctorId: 1, clinicLocalDateKey: 1 },
  { unique: true, partialFilterExpression: { occupiesSlot: true } }
);
appointmentSchema.index({ clinicLocalDateKey: 1, status: 1, specialtyId: 1 });

module.exports = mongoose.model("Appointment", appointmentSchema);
