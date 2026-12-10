const NotificationDelivery = require("../../models/NotificationDelivery");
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

const createNotificationService = ({
  emailAdapter = createEmailAdapter(),
  DeliveryModel = NotificationDelivery,
} = {}) => {
  // Records a delivery, sends one email without attachments, and marks the
  // delivery sent or failed. Never throws.
  const deliverEmail = async ({ type, to, recipientUserId, appointmentId, locale, branding, template }) => {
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
        status: "pending",
        attempts: 1,
      });
      const result = await emailAdapter.send({
        from: formatSender(branding.senderName),
        to,
        subject: template.subject,
        text: template.text,
        html: template.html,
      });
      await DeliveryModel.updateOne(
        { _id: delivery._id },
        { $set: { status: "sent", providerMessageId: result.providerMessageId } }
      );
      return { status: "sent", deliveryId: delivery._id };
    } catch (error) {
      if (delivery?._id) {
        await DeliveryModel.updateOne(
          { _id: delivery._id },
          { $set: { status: "failed", lastErrorCode: classifyEmailError(error) } }
        ).catch(() => {});
      }
      return { status: "failed", errorCode: classifyEmailError(error) };
    }
  };

  return {
    async sendAppointmentConfirmation({
      to,
      recipientUserId,
      appointmentId,
      barcodeText,
      appointmentDate,
      locale = "fr",
    }) {
      const branding = await getClinicBranding(locale);
      const template = renderAppointmentConfirmation({
        locale,
        branding,
        barcodeText,
        imageSources: Object.fromEntries(
          BARCODE_FORMATS.map((format) => [format, `cid:ticket-${format}`])
        ),
        appointmentDate,
        timeZone: await getClinicTimezone(),
      });

      let delivery;
      try {
        const attachments = await buildTicketAttachments(barcodeText);
        delivery = await DeliveryModel.create({
          type: "appointment_confirmation",
          channel: "email",
          recipientUserId,
          recipientEmail: to,
          templateKey: "appointment_confirmation",
          locale,
          appointmentId,
          status: "pending",
          attempts: 1,
        });

        const result = await emailAdapter.send({
          from: formatSender(branding.senderName),
          to,
          subject: template.subject,
          text: template.text,
          html: template.html,
          attachments,
        });

        await DeliveryModel.updateOne(
          { _id: delivery._id },
          {
            $set: {
              status: "sent",
              providerMessageId: result.providerMessageId,
            },
          }
        );

        return { status: "sent", deliveryId: delivery._id };
      } catch (error) {
        if (delivery?._id) {
          await DeliveryModel.updateOne(
            { _id: delivery._id },
            {
              $set: {
                status: "failed",
                lastErrorCode: classifyEmailError(error),
              },
            }
          ).catch(() => {});
        }

        return {
          status: "failed",
          errorCode: classifyEmailError(error),
        };
      }
    },
    async sendDoctorSuspension({
      to,
      recipientUserId,
      appointmentId,
      doctorName,
      appointmentDate,
      locale = "fr",
    }) {
      const branding = await getClinicBranding(locale);
      const template = renderDoctorSuspension({
        locale,
        branding,
        doctorName,
        appointmentDate,
        timeZone: await getClinicTimezone(),
      });
      return deliverEmail({
        type: "doctor_suspension",
        to,
        recipientUserId,
        appointmentId,
        locale,
        branding,
        template,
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
      const branding = await getClinicBranding(locale);
      const template = renderAppointmentCancellation({
        locale,
        category,
        branding,
        doctorName,
        appointmentDate,
        timeZone: await getClinicTimezone(),
      });
      return deliverEmail({
        type: "appointment_cancelled",
        to,
        recipientUserId,
        appointmentId,
        locale,
        branding,
        template,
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
      const branding = await getClinicBranding(locale);
      const template = renderAppointmentReminder({
        locale,
        branding,
        doctorName,
        appointmentDate,
        barcodeText,
        timeZone: await getClinicTimezone(),
      });
      return deliverEmail({
        type: "appointment_reminder",
        to,
        recipientUserId,
        appointmentId,
        locale,
        branding,
        template,
      });
    },
    // T35: the link carries the raw token; it is never stored or logged.
    async sendEmailVerification({ to, recipientUserId, link, locale = "fr" }) {
      const branding = await getClinicBranding(locale);
      return deliverEmail({
        type: "email_verification",
        to,
        recipientUserId,
        locale,
        branding,
        template: renderEmailVerification({ locale, link, branding }),
      });
    },

    async sendPasswordReset({ to, recipientUserId, link, locale = "fr" }) {
      const branding = await getClinicBranding(locale);
      return deliverEmail({
        type: "password_reset",
        to,
        recipientUserId,
        locale,
        branding,
        template: renderPasswordReset({ locale, link, branding }),
      });
    },
  };
};

const notificationService = createNotificationService();

module.exports = {
  classifyEmailError,
  createNotificationService,
  formatSender,
  notificationService,
  sendAppointmentConfirmation:
    notificationService.sendAppointmentConfirmation.bind(notificationService),
};
