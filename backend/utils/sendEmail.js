const { createEmailAdapter } = require("../services/notifications/emailAdapter");
const {
  renderAppointmentConfirmation,
} = require("../services/notifications/emailTemplates");

const sendEmail = async (options) => {
  const template = renderAppointmentConfirmation({
    locale: options.locale || "fr",
    barcodeText: options.barcodeText,
    barcodeImage: options.barcodeImage,
    appointmentDate: options.appointmentDate,
  });

  return createEmailAdapter().send({
    from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
    to: options.to,
    subject: options.subject || template.subject,
    text: template.text,
    html: template.html,
    attachments: [
      {
        filename: "barcode.png",
        content: options.barcodeImage.split("base64,")[1],
        encoding: "base64",
      },
    ],
  });
};

module.exports = sendEmail;
