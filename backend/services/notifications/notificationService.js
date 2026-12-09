const NotificationDelivery = require("../../models/NotificationDelivery");
const { createEmailAdapter } = require("./emailAdapter");
const {
  renderAppointmentConfirmation,
  renderDoctorSuspension,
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
} = {}) => ({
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
    let delivery;
    try {
      delivery = await DeliveryModel.create({
        type: "doctor_suspension",
        channel: "email",
        recipientUserId,
        recipientEmail: to,
        templateKey: "doctor_suspension",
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
  },
});

const notificationService = createNotificationService();

module.exports = {
  classifyEmailError,
  createNotificationService,
  formatSender,
  notificationService,
  sendAppointmentConfirmation:
    notificationService.sendAppointmentConfirmation.bind(notificationService),
};
