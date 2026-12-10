const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const Doctor = require("../models/Doctor");
const PatientProfile = require("../models/PatientProfile");
const { resolveTicketRecipient } = require("../services/bookingService");
const { notificationService } = require("../services/notifications/notificationService");

const HOUR_MS = 60 * 60 * 1000;
const WINDOW_START_HOURS = 20;
const WINDOW_END_HOURS = 28;
const LOCALES = ["fr", "en", "ar"];

// The patient's language is not stored, so reminders use the clinic default.
const resolveLocale = (config) =>
  LOCALES.includes(config?.defaultLanguage) ? config.defaultLanguage : "fr";

// Sends one reminder per `booked` appointment starting in 20–28 h. Each
// appointment is claimed by setting reminderSentAt atomically *before* sending,
// so concurrent or repeated runs never send twice. A failed send is recorded
// as a failed NotificationDelivery row; jobs/emailRetryJob.js retries it (T40).
const sendDueReminders = async ({ now = new Date(), notifications = notificationService } = {}) => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("remindersEnabled defaultLanguage")
    .lean();
  if (!config?.remindersEnabled) return { claimed: 0, sent: 0, failed: 0, skipped: true };

  const window = {
    $gte: new Date(now.getTime() + WINDOW_START_HOURS * HOUR_MS),
    $lte: new Date(now.getTime() + WINDOW_END_HOURS * HOUR_MS),
  };
  const candidates = await Appointment.find({
    status: "booked",
    reminderSentAt: null,
    appointmentDateUtc: window,
  }).select("_id");

  const locale = resolveLocale(config);
  const result = { claimed: 0, sent: 0, failed: 0, skipped: false };
  for (const { _id } of candidates) {
    const appointment = await Appointment.findOneAndUpdate(
      { _id, status: "booked", reminderSentAt: null, appointmentDateUtc: window },
      { $set: { reminderSentAt: now } },
      { returnDocument: "after" }
    ).lean();
    // Another run claimed it, or it was cancelled in between.
    if (!appointment) continue;
    result.claimed += 1;

    try {
      const profile = await PatientProfile.findById(appointment.patientProfileId)
        .select("userId email")
        .lean();
      const recipient = profile ? await resolveTicketRecipient(profile) : null;
      if (!recipient) continue;
      const doctor = await Doctor.findById(appointment.doctorId).select("fullName").lean();
      const delivery = await notifications.sendAppointmentReminder({
        to: recipient.to,
        recipientUserId: recipient.recipientUserId,
        appointmentId: appointment._id,
        doctorName: doctor?.fullName || "",
        appointmentDate: appointment.appointmentDateUtc,
        barcodeText: appointment.barcodeToken,
        locale,
      });
      if (delivery?.status === "sent") result.sent += 1;
      else result.failed += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
};

module.exports = { sendDueReminders, WINDOW_START_HOURS, WINDOW_END_HOURS };
