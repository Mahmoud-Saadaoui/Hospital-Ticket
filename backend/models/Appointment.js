const mongoose = require("mongoose");
const User = require("./User");
const Doctor = require("./Doctor");
const { isValidClinicSlot } = require("../utils/timezone");

const appointmentSchema = new mongoose.Schema({
  barcode: {
    type: String,
    unique: true,
    index: true,
    required: true,
  },
  doctor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Doctor",
    required: true,
  },
  patient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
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
  barcodeImage: {
    type: String,
  },
});

appointmentSchema.index(
  { doctor: 1, appointmentDate: 1 },
  { unique: true }
);

module.exports = mongoose.model("Appointment", appointmentSchema);
