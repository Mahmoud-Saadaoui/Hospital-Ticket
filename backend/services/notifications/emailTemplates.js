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

const suspensionLabels = {
  fr: {
    subject: "Modification de votre rendez-vous",
    heading: "Modification de rendez-vous",
    message: "Votre médecin ne pourra pas assurer ce rendez-vous. La clinique vous contactera pour la suite.",
  },
  en: {
    subject: "Appointment update",
    heading: "Appointment update",
    message: "Your doctor will not be available for this appointment. The clinic will contact you about the next steps.",
  },
  ar: {
    subject: "تحديث الموعد",
    heading: "تحديث الموعد",
    message: "لن يتمكن طبيبك من إجراء هذا الموعد. ستتواصل معك العيادة بشأن الخطوات التالية.",
  },
};

const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

// imageSources: { qr, code128 } — usually "cid:" references to inline attachments.
const renderAppointmentConfirmation = ({
  locale = "fr",
  barcodeText,
  imageSources = {},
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
      ${imageSources.qr ? `<img src="${escapeHtml(imageSources.qr)}" alt="${escapeHtml(copy.barcode)} QR" style="max-width:300px;" />` : ""}
      ${imageSources.code128 ? `<img src="${escapeHtml(imageSources.code128)}" alt="${escapeHtml(copy.barcode)} Code 128" style="max-width:300px;" />` : ""}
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
  renderDoctorSuspension: ({ locale = "fr", doctorName, appointmentDate }) => {
    const copy = suspensionLabels[locale] || suspensionLabels.fr;
    const formattedDate = new Intl.DateTimeFormat(
      locale === "ar" ? "ar-TN" : `${locale}-TN`,
      { dateStyle: "full", timeStyle: "short", timeZone: CLINIC_TIMEZONE }
    ).format(new Date(appointmentDate));
    return {
      subject: copy.subject,
      html: `<!doctype html><html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"><body><main><h2>${copy.heading}</h2><p>${copy.message}</p><p>${escapeHtml(doctorName)} — ${escapeHtml(formattedDate)}</p></main></body></html>`,
      text: `${copy.heading}\n${copy.message}\n${doctorName} — ${formattedDate}`,
    };
  },
};
