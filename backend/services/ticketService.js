const Appointment = require("../models/Appointment");
const { resolveUserScope } = require("./scopeService");
const { BARCODE_FORMATS, generateBarcodePng } = require("./barcodeService");
const { resolveTicketRecipient } = require("./bookingService");
const { sendAppointmentConfirmation } = require("./notifications/notificationService");

const errorWithCode = (code, message, status) =>
  Object.assign(new Error(message), { code, status });

const loadTicketAppointment = async (appointmentId) => {
  const appointment = await Appointment.findById(appointmentId)
    .select("barcodeToken appointmentDateUtc specialtyId patientProfileId")
    .populate("patientProfileId", "userId email")
    .lean();
  if (!appointment) {
    throw errorWithCode("APPOINTMENT_NOT_FOUND", "Appointment not found", 404);
  }
  return appointment;
};

// Admin: always. Owner (the profile's account): always. Staff: in scope only.
const assertTicketAccess = async (appointment, actor) => {
  const roles = actor?.roles || [];
  if (roles.includes("admin")) return;
  const ownerId = appointment.patientProfileId?.userId;
  if (ownerId && String(ownerId) === String(actor?.userId)) return;
  if (!roles.includes("staff")) throw errorWithCode("FORBIDDEN", "Forbidden", 403);
  const scope = await resolveUserScope(actor.user);
  if (!scope.canAccessSpecialty(appointment.specialtyId)) {
    throw errorWithCode("WRONG_DEPARTMENT", "Appointment is outside your department", 403);
  }
};

const getTicketImage = async ({ appointmentId, format, actor }) => {
  if (!BARCODE_FORMATS.includes(format)) {
    throw errorWithCode("VALIDATION_ERROR", "Invalid ticket image format", 400);
  }
  const appointment = await loadTicketAppointment(appointmentId);
  await assertTicketAccess(appointment, actor);
  return generateBarcodePng(appointment.barcodeToken, format);
};

const resendTicket = async ({
  appointmentId,
  actor,
  locale = "fr",
  notificationService = { sendAppointmentConfirmation },
}) => {
  const appointment = await loadTicketAppointment(appointmentId);
  await assertTicketAccess(appointment, actor);
  const recipient = appointment.patientProfileId
    ? await resolveTicketRecipient(appointment.patientProfileId)
    : null;
  if (!recipient) throw errorWithCode("NO_EMAIL_ON_FILE", "No email on file", 400);
  const result = await notificationService.sendAppointmentConfirmation({
    ...recipient,
    appointmentId: appointment._id,
    barcodeText: appointment.barcodeToken,
    appointmentDate: appointment.appointmentDateUtc,
    locale,
  });
  if (result.status === "failed") {
    throw errorWithCode("EMAIL_SEND_FAILED", "Email delivery failed", 502);
  }
  return { sent: true, deliveryId: result.deliveryId };
};

module.exports = { assertTicketAccess, getTicketImage, resendTicket };
