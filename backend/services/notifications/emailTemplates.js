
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

// T56: appended to a walk-in ticket when the email has no account yet.
const inviteLabels = {
  fr: {
    heading: "Activez votre compte pour suivre vos rendez-vous",
    message: (name) => `La clinique a enregistré ce rendez-vous au nom de ${name}. Activez votre compte pour retrouver vos rendez-vous en ligne.`,
    action: "Activer mon compte",
    expiry: "Ce lien est valable 30 jours. Si ce rendez-vous ne vous concerne pas, ignorez ce message.",
  },
  en: {
    heading: "Activate your account to follow your appointments",
    message: (name) => `The clinic booked this appointment for ${name}. Activate your account to see your appointments online.`,
    action: "Activate my account",
    expiry: "This link is valid for 30 days. If this appointment is not yours, ignore this message.",
  },
  ar: {
    heading: "فعّل حسابك لمتابعة مواعيدك",
    message: (name) => `سجّلت العيادة هذا الموعد باسم ${name}. فعّل حسابك لتجد مواعيدك على الإنترنت.`,
    action: "تفعيل حسابي",
    expiry: "هذا الرابط صالح لمدة 30 يوماً. إذا لم يكن هذا الموعد يخصّك، تجاهل هذه الرسالة.",
  },
};

const renderInvite = (locale, invite) => {
  if (!invite?.link) return { html: "", text: "" };
  const copy = inviteLabels[locale] || inviteLabels.fr;
  const name = String(invite.patientName || "").trim();
  return {
    html: `<section><h3>${copy.heading}</h3><p>${escapeHtml(copy.message(name))}</p><p><a href="${escapeHtml(invite.link)}">${copy.action}</a></p><p>${copy.expiry}</p></section>`,
    text: `\n\n${copy.heading}\n${copy.message(name)}\n${invite.link}\n${copy.expiry}`,
  };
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

const verificationLabels = {
  fr: {
    subject: "Confirmez votre adresse e-mail",
    heading: "Confirmez votre adresse e-mail",
    message: "Cliquez sur le lien ci-dessous pour confirmer votre adresse e-mail. Vous pourrez ensuite prendre rendez-vous.",
    action: "Confirmer mon e-mail",
    expiry: "Ce lien est valable 24 heures. Si vous n'avez pas créé de compte, ignorez cet e-mail.",
  },
  en: {
    subject: "Confirm your email address",
    heading: "Confirm your email address",
    message: "Click the link below to confirm your email address. You can then book appointments.",
    action: "Confirm my email",
    expiry: "This link is valid for 24 hours. If you did not create an account, ignore this email.",
  },
  ar: {
    subject: "تأكيد بريدك الإلكتروني",
    heading: "تأكيد بريدك الإلكتروني",
    message: "اضغط على الرابط أدناه لتأكيد بريدك الإلكتروني. بعد ذلك يمكنك حجز المواعيد.",
    action: "تأكيد بريدي الإلكتروني",
    expiry: "هذا الرابط صالح لمدة 24 ساعة. إذا لم تقم بإنشاء حساب، تجاهل هذه الرسالة.",
  },
};

const passwordResetLabels = {
  fr: {
    subject: "Réinitialisation de votre mot de passe",
    heading: "Réinitialisez votre mot de passe",
    message: "Une demande de réinitialisation du mot de passe a été faite pour votre compte. Cliquez sur le lien ci-dessous pour choisir un nouveau mot de passe.",
    action: "Choisir un nouveau mot de passe",
    expiry: "Ce lien est valable 1 heure et ne fonctionne qu'une fois. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe ne change pas.",
  },
  en: {
    subject: "Reset your password",
    heading: "Reset your password",
    message: "Someone asked to reset the password of your account. Click the link below to choose a new password.",
    action: "Choose a new password",
    expiry: "This link is valid for 1 hour and works once. If you did not ask for this, ignore this email: your password stays the same.",
  },
  ar: {
    subject: "إعادة تعيين كلمة المرور",
    heading: "أعد تعيين كلمة المرور",
    message: "تم طلب إعادة تعيين كلمة المرور لحسابك. اضغط على الرابط أدناه لاختيار كلمة مرور جديدة.",
    action: "اختيار كلمة مرور جديدة",
    expiry: "هذا الرابط صالح لمدة ساعة واحدة ويعمل مرة واحدة فقط. إذا لم تطلب ذلك، تجاهل هذه الرسالة: كلمة المرور لن تتغير.",
  },
};

// T38: one subject and heading per audience, one message per reason category.
// The free-text reason is never included (it may name people or symptoms).
const cancellationLabels = {
  fr: {
    subject: "Annulation de votre rendez-vous",
    heading: "Rendez-vous annulé",
    confirmationSubject: "Confirmation d'annulation",
    confirmationHeading: "Votre annulation est confirmée",
    doctor: "Médecin",
    date: "Date du rendez-vous",
    reasons: {
      patient_request: "Votre rendez-vous a bien été annulé à votre demande. Vous pouvez reprendre rendez-vous à tout moment.",
      clinic: "La clinique a annulé votre rendez-vous. Vous pouvez reprendre rendez-vous ou contacter la clinique.",
      schedule_conflict: "Votre rendez-vous a été annulé car le médecin ou la clinique n'est pas disponible à cette date. Vous pouvez reprendre rendez-vous ou contacter la clinique.",
    },
  },
  en: {
    subject: "Your appointment was cancelled",
    heading: "Appointment cancelled",
    confirmationSubject: "Cancellation confirmed",
    confirmationHeading: "Your cancellation is confirmed",
    doctor: "Doctor",
    date: "Appointment date",
    reasons: {
      patient_request: "Your appointment was cancelled as you asked. You can book a new appointment at any time.",
      clinic: "The clinic cancelled your appointment. You can book a new appointment or contact the clinic.",
      schedule_conflict: "Your appointment was cancelled because the doctor or the clinic is not available at that time. You can book a new appointment or contact the clinic.",
    },
  },
  ar: {
    subject: "تم إلغاء موعدك",
    heading: "تم إلغاء الموعد",
    confirmationSubject: "تأكيد الإلغاء",
    confirmationHeading: "تم تأكيد إلغاء موعدك",
    doctor: "الطبيب",
    date: "تاريخ الموعد",
    reasons: {
      patient_request: "تم إلغاء موعدك بناءً على طلبك. يمكنك حجز موعد جديد في أي وقت.",
      clinic: "قامت العيادة بإلغاء موعدك. يمكنك حجز موعد جديد أو التواصل مع العيادة.",
      schedule_conflict: "تم إلغاء موعدك لأن الطبيب أو العيادة غير متاح في هذا الموعد. يمكنك حجز موعد جديد أو التواصل مع العيادة.",
    },
  },
};

// T39: day-before reminder. No free text, only doctor, date, and ticket code.
const reminderLabels = {
  fr: {
    subject: "Rappel : votre rendez-vous de demain",
    heading: "Rappel de rendez-vous",
    message: "Nous vous rappelons votre rendez-vous. Veuillez vous présenter à l'heure prévue avec votre ticket.",
    doctor: "Médecin",
    date: "Date du rendez-vous",
    barcode: "Code du ticket",
  },
  en: {
    subject: "Reminder: your appointment tomorrow",
    heading: "Appointment reminder",
    message: "This is a reminder of your appointment. Please arrive on time and bring your ticket.",
    doctor: "Doctor",
    date: "Appointment date",
    barcode: "Ticket code",
  },
  ar: {
    subject: "تذكير: موعدك غداً",
    heading: "تذكير بالموعد",
    message: "نذكّرك بموعدك. يرجى الحضور في الوقت المحدد مع تذكرتك.",
    doctor: "الطبيب",
    date: "تاريخ الموعد",
    barcode: "رمز التذكرة",
  },
};

const CANCELLATION_CATEGORIES = Object.keys(cancellationLabels.fr.reasons);

const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

// T27: clinic name and logo at the top of every email. Only an https logo URL
// (Cloudinary) is embedded; anything else is dropped.
const renderBrandHeader = (branding = {}) => {
  const name = String(branding.name || "").trim();
  const logoUrl = /^https:\/\//.test(branding.logoUrl || "") ? branding.logoUrl : "";
  if (!name && !logoUrl) return "";
  const logo = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(name)}" style="max-height:64px;max-width:200px;" />`
    : "";
  const title = name ? `<p><strong>${escapeHtml(name)}</strong></p>` : "";
  return `<header>${logo}${title}</header>`;
};

const brandTextLine = (branding = {}) => {
  const name = String(branding.name || "").trim();
  return name ? `${name}\n` : "";
};

// imageSources: { qr, code128 } — usually "cid:" references to inline attachments.
const renderAppointmentConfirmation = ({
  locale = "fr",
  barcodeText,
  imageSources = {},
  appointmentDate,
  timeZone,
  branding,
  invite,
}) => {
  const copy = labels[locale] || labels.fr;
  const inviteBlock = renderInvite(locale, invite);
  const formattedDate = new Intl.DateTimeFormat(
    locale === "ar" ? "ar-TN" : `${locale}-TN`,
    {
      dateStyle: "full",
      timeStyle: "short",
      timeZone,
    }
  ).format(new Date(appointmentDate));

  return {
    subject: copy.subject,
    html: `<!doctype html>
<html lang="${locale}" dir="${copy.direction}">
  <body>
    ${renderBrandHeader(branding)}
    <main>
      <h2>${copy.heading}</h2>
      <p>${copy.barcode}: <strong>${escapeHtml(barcodeText)}</strong></p>
      <p>${copy.date}: <strong>${escapeHtml(formattedDate)}</strong></p>
      ${imageSources.qr ? `<img src="${escapeHtml(imageSources.qr)}" alt="${escapeHtml(copy.barcode)} QR" style="max-width:300px;" />` : ""}
      ${imageSources.code128 ? `<img src="${escapeHtml(imageSources.code128)}" alt="${escapeHtml(copy.barcode)} Code 128" style="max-width:300px;" />` : ""}
      <p>${copy.reminder}</p>
      ${inviteBlock.html}
    </main>
  </body>
</html>`,
    text: `${brandTextLine(branding)}${copy.heading}\n${copy.barcode}: ${barcodeText}\n${copy.date}: ${formattedDate}\n${copy.reminder}${inviteBlock.text}`,
  };
};

const renderLinkEmail = (labelsByLocale, { locale = "fr", link, branding }) => {
  const copy = labelsByLocale[locale] || labelsByLocale.fr;
  const dir = locale === "ar" ? "rtl" : "ltr";
  return {
    subject: copy.subject,
    html: `<!doctype html><html lang="${locale}" dir="${dir}"><body>${renderBrandHeader(branding)}<main><h2>${copy.heading}</h2><p>${copy.message}</p><p><a href="${escapeHtml(link)}">${copy.action}</a></p><p>${copy.expiry}</p></main></body></html>`,
    text: `${brandTextLine(branding)}${copy.heading}\n${copy.message}\n${link}\n${copy.expiry}`,
  };
};

const renderEmailVerification = (options) => renderLinkEmail(verificationLabels, options);
const renderPasswordReset = (options) => renderLinkEmail(passwordResetLabels, options);

const formatAppointmentDate = (locale, appointmentDate, timeZone) =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : `${locale}-TN`, {
    dateStyle: "full",
    timeStyle: "short",
    timeZone,
  }).format(new Date(appointmentDate));

const renderAppointmentCancellation = ({
  locale = "fr",
  category = "clinic",
  doctorName,
  appointmentDate,
  timeZone,
  branding,
}) => {
  const copy = cancellationLabels[locale] || cancellationLabels.fr;
  const isConfirmation = category === "patient_request";
  const subject = isConfirmation ? copy.confirmationSubject : copy.subject;
  const heading = isConfirmation ? copy.confirmationHeading : copy.heading;
  const message = copy.reasons[category] || copy.reasons.clinic;
  const formattedDate = formatAppointmentDate(locale, appointmentDate, timeZone);
  const doctorLine = doctorName ? `<p>${copy.doctor}: <strong>${escapeHtml(doctorName)}</strong></p>` : "";
  return {
    subject,
    html: `<!doctype html><html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"><body>${renderBrandHeader(branding)}<main><h2>${heading}</h2><p>${message}</p>${doctorLine}<p>${copy.date}: <strong>${escapeHtml(formattedDate)}</strong></p></main></body></html>`,
    text: `${brandTextLine(branding)}${heading}\n${message}\n${doctorName ? `${copy.doctor}: ${doctorName}\n` : ""}${copy.date}: ${formattedDate}`,
  };
};

const renderAppointmentReminder = ({
  locale = "fr",
  doctorName,
  appointmentDate,
  barcodeText,
  timeZone,
  branding,
}) => {
  const copy = reminderLabels[locale] || reminderLabels.fr;
  const lang = reminderLabels[locale] ? locale : "fr";
  const formattedDate = formatAppointmentDate(lang, appointmentDate, timeZone);
  const doctorLine = doctorName ? `<p>${copy.doctor}: <strong>${escapeHtml(doctorName)}</strong></p>` : "";
  const barcodeLine = barcodeText ? `<p>${copy.barcode}: <strong>${escapeHtml(barcodeText)}</strong></p>` : "";
  return {
    subject: copy.subject,
    html: `<!doctype html><html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}"><body>${renderBrandHeader(branding)}<main><h2>${copy.heading}</h2><p>${copy.message}</p>${doctorLine}<p>${copy.date}: <strong>${escapeHtml(formattedDate)}</strong></p>${barcodeLine}</main></body></html>`,
    text: `${brandTextLine(branding)}${copy.heading}\n${copy.message}\n${doctorName ? `${copy.doctor}: ${doctorName}\n` : ""}${copy.date}: ${formattedDate}${barcodeText ? `\n${copy.barcode}: ${barcodeText}` : ""}`,
  };
};

module.exports = {
  CANCELLATION_CATEGORIES,
  renderAppointmentReminder,
  escapeHtml,
  renderAppointmentCancellation,
  renderEmailVerification,
  renderPasswordReset,
  renderBrandHeader,
  renderAppointmentConfirmation,
  renderDoctorSuspension: ({ locale = "fr", doctorName, appointmentDate, timeZone, branding }) => {
    const copy = suspensionLabels[locale] || suspensionLabels.fr;
    const formattedDate = new Intl.DateTimeFormat(
      locale === "ar" ? "ar-TN" : `${locale}-TN`,
      { dateStyle: "full", timeStyle: "short", timeZone }
    ).format(new Date(appointmentDate));
    return {
      subject: copy.subject,
      html: `<!doctype html><html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"><body>${renderBrandHeader(branding)}<main><h2>${copy.heading}</h2><p>${copy.message}</p><p>${escapeHtml(doctorName)} — ${escapeHtml(formattedDate)}</p></main></body></html>`,
      text: `${brandTextLine(branding)}${copy.heading}\n${copy.message}\n${doctorName} — ${formattedDate}`,
    };
  },
};
