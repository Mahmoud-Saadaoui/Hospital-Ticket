const NotificationDelivery = require("../../models/NotificationDelivery");
const Appointment = require("../../models/Appointment");
const Doctor = require("../../models/Doctor");
const { createEmailAdapter } = require("./emailAdapter");
const {
  renderAppointmentCancellation,
  renderAppointmentConfirmation,
  renderAppointmentReminder,
  renderDoctorSuspension,
  renderEmailVerification,
  renderPasswordReset,
} = require("./emailTemplates");
const { getClinicTimezone, getClinicBranding } = require("../clinicConfigService");
const { BARCODE_FORMATS, generateBarcodePng } = require("../barcodeService");

// Ticket images are generated at send time and embedded as inline (cid) attachments.
const buildTicketAttachments = async (barcodeText) => {
  const pngs = await Promise.all(
    BARCODE_FORMATS.map((format) => generateBarcodePng(barcodeText, format))
  );
  return BARCODE_FORMATS.map((format, index) => ({
    filename: `ticket-${format}.png`,
    content: pngs[index],
    contentType: "image/png",
    cid: `ticket-${format}`,
  }));
};

// T27: "Clinic sender name" <address>. The address stays the configured one
// (EMAIL_FROM or EMAIL_USER, possibly already "Name <addr>"); only the display
// name comes from the clinic settings. Without a sender name, nothing changes.
const formatSender = (senderName, base = process.env.EMAIL_FROM || process.env.EMAIL_USER) => {
  const name = String(senderName || "").replace(/[\r\n"<>@\\]/g, "").trim();
  if (!name || !base) return base;
  const address = /<([^<>]+)>/.exec(base)?.[1]?.trim() || base.trim();
  return `"${name}" <${address}>`;
};

const classifyEmailError = () => "EMAIL_DELIVERY_FAILED";

// T40: a failed send of these types is retried 3 times (5 min, 30 min, 2 h)
// because it can be rebuilt from the appointment. Verification and reset
// emails carry a one-time token that is never stored, so they are not retried:
// the user asks for a new link instead.
const MINUTE_MS = 60 * 1000;
const RETRY_DELAYS_MS = [5 * MINUTE_MS, 30 * MINUTE_MS, 120 * MINUTE_MS];
const RETRYABLE_TYPES = [
  "appointment_confirmation",
  "appointment_reminder",
  "appointment_cancelled",
  "doctor_suspension",
];
const isRetryableType = (type) => RETRYABLE_TYPES.includes(type);

// `attempts` counts sends already made, so the 4th failure is final.
const nextAttemptAfter = (type, attempts, now) =>
  isRetryableType(type) && attempts >= 1 && attempts <= RETRY_DELAYS_MS.length
    ? new Date(now.getTime() + RETRY_DELAYS_MS[attempts - 1])
    : null;

const ticketImageSources = () =>
  Object.fromEntries(BARCODE_FORMATS.map((format) => [format, `cid:ticket-${format}`]));

// Renders one email. Returns { branding, template, attachments? }.
const buildMessage = async (type, params) => {
  const { locale } = params;
  const branding = await getClinicBranding(locale);
  switch (type) {
    case "appointment_confirmation":
      return {
        branding,
        template: renderAppointmentConfirmation({
          locale,
          branding,
          barcodeText: params.barcodeText,
          imageSources: ticketImageSources(),
          appointmentDate: params.appointmentDate,
          timeZone: await getClinicTimezone(),
          invite: params.invite,
        }),
        attachments: await buildTicketAttachments(params.barcodeText),
      };
    case "doctor_suspension":
      return {
        branding,
        template: renderDoctorSuspension({
          locale,
          branding,
          doctorName: params.doctorName,
          appointmentDate: params.appointmentDate,
          timeZone: await getClinicTimezone(),
        }),
      };
    case "appointment_cancelled":
      return {
        branding,
        template: renderAppointmentCancellation({
          locale,
          category: params.category,
          branding,
          doctorName: params.doctorName,
          appointmentDate: params.appointmentDate,
          timeZone: await getClinicTimezone(),
        }),
      };
    case "appointment_reminder":
      return {
        branding,
        template: renderAppointmentReminder({
          locale,
          branding,
          doctorName: params.doctorName,
          appointmentDate: params.appointmentDate,
          barcodeText: params.barcodeText,
          timeZone: await getClinicTimezone(),
        }),
      };
    case "email_verification":
      return {
        branding,
        template: renderEmailVerification({ locale, link: params.link, branding }),
      };
    case "password_reset":
      return {
        branding,
        template: renderPasswordReset({ locale, link: params.link, branding }),
      };
    default:
      throw new Error("Unknown notification type");
  }
};

const createNotificationService = ({
  emailAdapter = createEmailAdapter(),
  DeliveryModel = NotificationDelivery,
  AppointmentModel = Appointment,
  DoctorModel = Doctor,
  clock = () => new Date(),
} = {}) => {
  // Builds and sends the email of an existing delivery row, then marks it sent
  // or failed. On failure, schedules the next automatic retry unless
  // `autoRetry` is false (an admin resend). Never throws.
  const sendForDelivery = async (delivery, build, { autoRetry = true } = {}) => {
    try {
      const { branding, template, attachments } = await build();
      const result = await emailAdapter.send({
        from: formatSender(branding.senderName),
        to: delivery.recipientEmail,
        subject: template.subject,
        text: template.text,
        html: template.html,
        ...(attachments ? { attachments } : {}),
      });
      await DeliveryModel.updateOne(
        { _id: delivery._id },
        {
          $set: {
            status: "sent",
            providerMessageId: result.providerMessageId,
            lastErrorCode: null,
            nextAttemptAt: null,
          },
        }
      );
      return { status: "sent", deliveryId: delivery._id };
    } catch (error) {
      const errorCode = classifyEmailError(error);
      const nextAttemptAt = autoRetry
        ? nextAttemptAfter(delivery.type, delivery.attempts, clock())
        : null;
      await DeliveryModel.updateOne(
        { _id: delivery._id },
        { $set: { status: "failed", lastErrorCode: errorCode, nextAttemptAt } }
      ).catch(() => {});
      return { status: "failed", errorCode, deliveryId: delivery._id };
    }
  };

  // Records a delivery and sends it once. Never throws.
  const deliverEmail = async ({
    type,
    to,
    recipientUserId,
    appointmentId,
    locale,
    context,
    params,
  }) => {
    let delivery;
    try {
      delivery = await DeliveryModel.create({
        type,
        channel: "email",
        recipientUserId,
        recipientEmail: to,
        templateKey: type,
        locale,
        appointmentId,
        context,
        status: "pending",
        attempts: 1,
      });
    } catch (error) {
      return { status: "failed", errorCode: classifyEmailError(error) };
    }
    return sendForDelivery(delivery, () => buildMessage(type, { locale, ...params }));
  };

  // Render inputs for a retry, read again from the appointment. Null when the
  // email is no longer useful (appointment gone, no longer booked, or a
  // reminder for an appointment that has already started).
  const loadRetryParams = async (delivery) => {
    if (!isRetryableType(delivery.type) || !delivery.appointmentId) return null;
    const appointment = await AppointmentModel.findById(delivery.appointmentId)
      .select("status appointmentDateUtc barcodeToken doctorId")
      .lean();
    if (!appointment) return null;
    const needsBooked = ["appointment_confirmation", "appointment_reminder"];
    if (needsBooked.includes(delivery.type) && appointment.status !== "booked") return null;
    if (delivery.type === "appointment_reminder" && appointment.appointmentDateUtc <= clock()) {
      return null;
    }
    const doctor = await DoctorModel.findById(appointment.doctorId).select("fullName").lean();
    return {
      barcodeText: appointment.barcodeToken,
      appointmentDate: appointment.appointmentDateUtc,
      doctorName: doctor?.fullName || "",
      category: delivery.context?.category || undefined,
    };
  };

  return {
    // T40: sends a claimed delivery again (the caller already incremented
    // `attempts`). Returns { status: "sent" | "failed" | "skipped" }.
    async retryDelivery(delivery, { autoRetry = true } = {}) {
      let params;
      try {
        params = await loadRetryParams(delivery);
      } catch (error) {
        params = undefined;
      }
      if (params === null) {
        await DeliveryModel.updateOne(
          { _id: delivery._id },
          { $set: { status: "skipped", nextAttemptAt: null } }
        ).catch(() => {});
        return { status: "skipped", deliveryId: delivery._id };
      }
      return sendForDelivery(
        delivery,
        async () => {
          if (!params) throw new Error("Retry data unavailable");
          return buildMessage(delivery.type, { locale: delivery.locale, ...params });
        },
        { autoRetry }
      );
    },
    async sendAppointmentConfirmation({
      to,
      recipientUserId,
      appointmentId,
      barcodeText,
      appointmentDate,
      locale = "fr",
      // T56: { link, patientName }. Not stored, so a retried email goes
      // without it (the raw token exists only in the first email).
      invite,
    }) {
      return deliverEmail({
        type: "appointment_confirmation",
        to,
        recipientUserId,
        appointmentId,
        locale,
        params: { barcodeText, appointmentDate, invite },
      });
    },
    async sendDoctorSuspension({
      to,
      recipientUserId,
      appointmentId,
      doctorName,
      appointmentDate,
      locale = "fr",
    }) {
      return deliverEmail({
        type: "doctor_suspension",
        to,
        recipientUserId,
        appointmentId,
        locale,
        params: { doctorName, appointmentDate },
      });
    },
    // T38: category is patient_request (confirmation), clinic, or schedule_conflict.
    async sendAppointmentCancellation({
      to,
      recipientUserId,
      appointmentId,
      category,
      doctorName,
      appointmentDate,
      locale = "fr",
    }) {
      return deliverEmail({
        type: "appointment_cancelled",
        to,
        recipientUserId,
        appointmentId,
        locale,
        context: { category: category || null },
        params: { category, doctorName, appointmentDate },
      });
    },
    // T39: day-before reminder, sent once by jobs/reminderJob.js.
    async sendAppointmentReminder({
      to,
      recipientUserId,
      appointmentId,
      doctorName,
      appointmentDate,
      barcodeText,
      locale = "fr",
    }) {
      return deliverEmail({
        type: "appointment_reminder",
        to,
        recipientUserId,
        appointmentId,
        locale,
        params: { doctorName, appointmentDate, barcodeText },
      });
    },
    // T35: the link carries the raw token; it is never stored or logged.
    async sendEmailVerification({ to, recipientUserId, link, locale = "fr" }) {
      return deliverEmail({
        type: "email_verification",
        to,
        recipientUserId,
        locale,
        params: { link },
      });
    },

    async sendPasswordReset({ to, recipientUserId, link, locale = "fr" }) {
      return deliverEmail({
        type: "password_reset",
        to,
        recipientUserId,
        locale,
        params: { link },
      });
    },
  };
};

const notificationService = createNotificationService();

module.exports = {
  RETRY_DELAYS_MS,
  RETRYABLE_TYPES,
  isRetryableType,
  nextAttemptAfter,
  classifyEmailError,
  createNotificationService,
  formatSender,
  notificationService,
  sendAppointmentConfirmation:
    notificationService.sendAppointmentConfirmation.bind(notificationService),
};
