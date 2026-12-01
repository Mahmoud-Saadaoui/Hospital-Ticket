const { CLINIC_TIMEZONE } = require("../../config/clinic");

const labels = {
  fr: {
    direction: "ltr",
    subject: "Confirmation de votre rendez-vous",
    heading: "Confirmation de rendez-vous",
    barcode: "Code du ticket",
    date: "Date du rendez-vous",
    reminder: "Veuillez vous présenter à l'heure prévue.",
  },
  en: {
    direction: "ltr",
    subject: "Appointment confirmation",
    heading: "Appointment confirmation",
    barcode: "Ticket code",
    date: "Appointment date",
    reminder: "Please arrive at your scheduled time.",
  },
  ar: {
    direction: "rtl",
    subject: "تأكيد الموعد",
    heading: "تأكيد الموعد",
    barcode: "رمز التذكرة",
    date: "تاريخ الموعد",
    reminder: "يرجى الحضور في الوقت المحدد.",
  },
};

const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const renderAppointmentConfirmation = ({
  locale = "fr",
  barcodeText,
  barcodeImage,
  appointmentDate,
}) => {
  const copy = labels[locale] || labels.fr;
  const formattedDate = new Intl.DateTimeFormat(
    locale === "ar" ? "ar-TN" : `${locale}-TN`,
    {
      dateStyle: "full",
      timeStyle: "short",
      timeZone: CLINIC_TIMEZONE,
    }
  ).format(new Date(appointmentDate));

  return {
    subject: copy.subject,
    html: `<!doctype html>
<html lang="${locale}" dir="${copy.direction}">
  <body>
    <main>
      <h2>${copy.heading}</h2>
      <p>${copy.barcode}: <strong>${escapeHtml(barcodeText)}</strong></p>
      <p>${copy.date}: <strong>${escapeHtml(formattedDate)}</strong></p>
      <img src="${escapeHtml(barcodeImage)}" alt="${escapeHtml(copy.barcode)}" style="max-width:300px;" />
      <p>${copy.reminder}</p>
    </main>
  </body>
</html>`,
    text: `${copy.heading}\n${copy.barcode}: ${barcodeText}\n${copy.date}: ${formattedDate}\n${copy.reminder}`,
  };
};

module.exports = {
  escapeHtml,
  renderAppointmentConfirmation,
};
