const NotificationDelivery = require("../../models/NotificationDelivery");
const { createEmailAdapter } = require("./emailAdapter");
const {
  renderAppointmentConfirmation,
  renderDoctorSuspension,
} = require("./emailTemplates");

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
    barcodeImage,
    barcodeImages,
    appointmentDate,
    locale = "fr",
  }) {
    const template = renderAppointmentConfirmation({
      locale,
      barcodeText,
      barcodeImage,
      barcodeImages,
      appointmentDate,
    });

    let delivery;
    try {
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
        from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
        to,
        subject: template.subject,
        text: template.text,
        html: template.html,
        attachments: [
          {
            filename: "barcode-code128.png",
            content: (barcodeImages?.code128 || barcodeImage).split("base64,")[1],
            encoding: "base64",
          },
          ...(barcodeImages?.qr
            ? [{
                filename: "barcode-qr.png",
                content: barcodeImages.qr.split("base64,")[1],
                encoding: "base64",
              }]
            : []),
        ],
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
    const template = renderDoctorSuspension({ locale, doctorName, appointmentDate });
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
        from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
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
  notificationService,
  sendAppointmentConfirmation:
    notificationService.sendAppointmentConfirmation.bind(notificationService),
};
