const Appointment = require("../models/Appointment");
const TicketPrintAudit = require("../models/TicketPrintAudit");
const { resolveUserScope } = require("./scopeService");

const maskPhone = (phone) =>
  typeof phone === "string" && phone.length >= 3 ? `***${phone.slice(-3)}` : null;

const printError = (code, message) => Object.assign(new Error(message), { code });

const printAppointment = async (
  appointmentId,
  { actor, actorUserId, reason, workstation = null }
) => {
  const appointment = await Appointment.findById(appointmentId)
    .populate("doctor", "fullName specialtyId")
    .populate("patientProfileId", "firstName lastName phone")
    .populate("patient", "name phone");
  if (!appointment) throw printError("APPOINTMENT_NOT_FOUND", "Appointment not found");

  if (!actor?.roles?.includes("admin")) {
    const scope = await resolveUserScope(actor);
    if (!scope.canAccessSpecialty(appointment.specialtyId || appointment.doctor?.specialtyId)) {
      throw printError("WRONG_DEPARTMENT", "Appointment is outside your department");
    }
  }

  const previous = await TicketPrintAudit.exists({ appointmentId });
  const profile = appointment.patientProfileId;
  const patient = appointment.patient;
  const payload = {
    appointmentId: appointment._id,
    action: previous ? "reprint" : "print",
    barcodeToken: appointment.barcodeToken || appointment.barcode,
    legacyBarcode: appointment.legacyBarcode || (
      String(appointment.barcode).startsWith("HOSP-") ? appointment.barcode : null
    ),
    barcodeImages: appointment.barcodeImages || {
      code128: appointment.barcodeImage || null,
      qr: null,
    },
    appointmentDate: appointment.appointmentDateUtc || appointment.appointmentDate,
    status: appointment.status,
    patient: {
      name: profile
        ? `${profile.firstName} ${profile.lastName || ""}`.trim()
        : patient?.name,
      phone: maskPhone(profile?.phone || patient?.phone),
    },
    doctor: {
      name: appointment.doctor?.fullName,
      specialtyId: appointment.specialtyId || appointment.doctor?.specialtyId,
    },
  };

  await TicketPrintAudit.create({
    appointmentId,
    actorUserId,
    action: payload.action,
    reason: reason || null,
    workstation,
  });
  return payload;
};

module.exports = { printAppointment };
