const Appointment = require("../models/Appointment");
const User = require("../models/User");
const httpStatusText = require("../utils/httpStatusText");
const { sendAppointmentConfirmation } = require("../services/notifications/notificationService");
const { resolveUserScope } = require("../services/scopeService");

const fail = (res, status, title, code) =>
  res.status(status).json({ status: httpStatusText.FAIL, data: { title, code } });

const resendTicket = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate("doctor", "fullName specialtyId")
      .populate("patientProfileId", "email userId")
      .populate("patient", "email");
    if (!appointment) return fail(res, 404, "Appointment not found", "APPOINTMENT_NOT_FOUND");

    const isAdmin = req.roles?.includes("admin");
    const isOwner = String(appointment.patient?._id || appointment.patient) === String(req.userId);
    if (!isAdmin && !isOwner) {
      if (!req.roles?.includes("staff")) return fail(res, 403, "Forbidden", "FORBIDDEN");
      const scope = await resolveUserScope(req.user);
      if (!scope.canAccessSpecialty(appointment.specialtyId || appointment.doctor?.specialtyId)) {
        return fail(res, 403, "Appointment is outside your department", "WRONG_DEPARTMENT");
      }
    }

    const email = appointment.patientProfileId?.email || appointment.patient?.email;
    if (!email) return fail(res, 400, "No email on file", "NO_EMAIL_ON_FILE");
    const result = await sendAppointmentConfirmation({
      to: email,
      recipientUserId: appointment.patientProfileId?.userId || appointment.patient?._id,
      appointmentId: appointment._id,
      barcodeText: appointment.barcodeToken || appointment.barcode,
      barcodeImage: appointment.barcodeImage,
      barcodeImages: appointment.barcodeImages,
      appointmentDate: appointment.appointmentDateUtc || appointment.appointmentDate,
      locale: req.language || "fr",
    });
    if (result.status === "failed") {
      return fail(res, 502, "Email delivery failed", "EMAIL_SEND_FAILED");
    }
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { ticket: { sent: true, deliveryId: result.deliveryId } },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = { resendTicket };
