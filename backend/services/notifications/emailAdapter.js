const nodemailer = require("nodemailer");

const createDefaultTransporter = () =>
  nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT) || 465,
    secure: process.env.EMAIL_SECURE !== "false",
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
  });

const createEmailAdapter = ({
  createTransporter = createDefaultTransporter,
} = {}) => ({
  async send(message) {
    const result = await createTransporter().sendMail(message);
    return {
      providerMessageId: result?.messageId || null,
    };
  },
});

module.exports = {
  createEmailAdapter,
};
