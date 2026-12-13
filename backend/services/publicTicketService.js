const Appointment = require("../models/Appointment");
const { getCachedClinicConfig } = require("./clinicConfigService");

// T55: what anyone holding the printed ticket (QR → /t/<token>) may read.
// The 96-bit token is the only credential, so the answer is read-only and
// minimal: never a phone, email, last name, specialty or barcode image.
const PUBLIC_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16}$/;

const notFound = () =>
  Object.assign(new Error("Appointment not found"), { code: "APPOINTMENT_NOT_FOUND" });

const getPublicTicket = async (token) => {
  if (typeof token !== "string" || !PUBLIC_TOKEN_PATTERN.test(token)) throw notFound();

  const appointment = await Appointment.findOne({ barcodeToken: token })
    .select("status appointmentDateUtc doctorId patientProfileId")
    .populate("doctorId", "fullName")
    .populate("patientProfileId", "firstName anonymizedAt")
    .lean();
  if (!appointment) throw notFound();

  const profile = appointment.patientProfileId;
  // A cancelled or anonymized appointment names nobody: the status only.
  if (appointment.status === "cancelled" || !profile || profile.anonymizedAt) {
    return { status: appointment.status };
  }

  const clinic = await getCachedClinicConfig();
  return {
    status: appointment.status,
    appointmentDate: appointment.appointmentDateUtc,
    patient: { firstName: profile.firstName || "" },
    doctor: { name: appointment.doctorId?.fullName || "" },
    clinic: { name: clinic.name, phone: clinic.contact.phone },
  };
};

module.exports = { PUBLIC_TOKEN_PATTERN, getPublicTicket };
