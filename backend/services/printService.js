const Appointment = require("../models/Appointment");
const TicketPrintAudit = require("../models/TicketPrintAudit");
const { resolveUserScope } = require("./scopeService");
const { generateBarcodeImages } = require("./barcodeService");
const { getCachedClinicConfig } = require("./clinicConfigService");

const maskPhone = (phone) =>
  typeof phone === "string" && phone.length >= 3 ? `***${phone.slice(-3)}` : null;

const printError = (code, message) => Object.assign(new Error(message), { code });

const printAppointment = async (
  appointmentId,
  { actor, actorUserId, reason, workstation = null }
) => {
  const appointment = await Appointment.findById(appointmentId)
    .populate("doctorId", "fullName")
    .populate("patientProfileId", "firstName lastName phone");
  if (!appointment) throw printError("APPOINTMENT_NOT_FOUND", "Appointment not found");

  if (!actor?.roles?.includes("admin")) {
    const scope = await resolveUserScope(actor);
    if (!scope.canAccessSpecialty(appointment.specialtyId)) {
      throw printError("WRONG_DEPARTMENT", "Appointment is outside your department");
    }
  }

  const previous = await TicketPrintAudit.exists({ appointmentId });
  const clinic = await getCachedClinicConfig();
  const profile = appointment.patientProfileId;
  // Images are generated for this print only (inline in the payload, never stored),
  // so the printed page does not wait on extra image requests.
  const payload = {
    appointmentId: appointment._id,
    action: previous ? "reprint" : "print",
    barcodeToken: appointment.barcodeToken,
    barcodeImages: await generateBarcodeImages(appointment.barcodeToken),
    appointmentDate: appointment.appointmentDateUtc,
    status: appointment.status,
    patient: {
      name: profile ? `${profile.firstName} ${profile.lastName || ""}`.trim() : null,
      phone: maskPhone(profile?.phone),
    },
    doctor: {
      name: appointment.doctorId?.fullName,
      specialtyId: appointment.specialtyId,
    },
    // T55: the ticket tells the patient whom to call to cancel or change.
    clinic: { name: clinic.name, phone: clinic.contact.phone },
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
