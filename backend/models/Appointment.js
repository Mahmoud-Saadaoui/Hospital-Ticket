const mongoose = require("mongoose");
const User = require("./User");
const Doctor = require("./Doctor");
const { isValidClinicSlot, getClinicDateKey } = require("../utils/timezone");

const appointmentSchema = new mongoose.Schema({
  barcode: {
    type: String,
    unique: true,
    index: true,
    required: true,
  },
  barcodeToken: {
    type: String,
    default: undefined,
    unique: true,
    sparse: true,
  },
  legacyBarcode: { type: String, default: null, index: true },
  doctor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Doctor",
    required: true,
  },
  doctorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Doctor",
    default: null,
    index: true,
  },
  patient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: false,
  },
  patientProfileId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PatientProfile",
    default: null,
    index: true,
  },
  appointmentDate: {
    type: Date,
    required: true,
    validate: {
      validator: function (date) {
        return isValidClinicSlot(date);
      },
      message: "Appointment are Only avaliable every half hours from 8am",
    },
  },
  appointmentDateUtc: { type: Date, default: null },
  clinicLocalDateKey: { type: String, default: null, index: true },
  status: {
    type: String,
    enum: ["booked", "checked_in", "completed", "cancelled", "no_show"],
    default: "booked",
    index: true,
  },
  occupiesSlot: { type: Boolean, default: true, index: true },
  specialtyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Specialty",
    default: null,
  },
  bookedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  confirmationState: {
    type: String,
    enum: ["normal", "pending", "failed"],
    default: "normal",
  },
  checkedInAt: { type: Date, default: null },
  checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  completedAt: { type: Date, default: null },
  completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  cancelledAt: { type: Date, default: null },
  cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  cancelReason: { type: String, default: null },
  noShowAt: { type: Date, default: null },
  noShowBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  followUpOf: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment", default: null },
  rescheduledTo: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment", default: null },
  source: {
    type: String,
    enum: ["online", "walk_in", "follow_up"],
    default: "online",
  },
  barcodeImage: {
    type: String,
  },
  barcodeImages: {
    code128: { type: String, default: null },
    qr: { type: String, default: null },
  },
}, { timestamps: true });

appointmentSchema.pre("validate", function normalizeAppointmentFields(next) {
  if (!this.appointmentDateUtc && this.appointmentDate) {
    this.appointmentDateUtc = this.appointmentDate;
  }
  if (!this.appointmentDate && this.appointmentDateUtc) {
    this.appointmentDate = this.appointmentDateUtc;
  }
  if (!this.clinicLocalDateKey && this.appointmentDate) {
    this.clinicLocalDateKey = getClinicDateKey(this.appointmentDate);
  }
  this.occupiesSlot = ["booked", "checked_in"].includes(this.status);
  next();
});

appointmentSchema.index({ doctor: 1, appointmentDate: 1 });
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
