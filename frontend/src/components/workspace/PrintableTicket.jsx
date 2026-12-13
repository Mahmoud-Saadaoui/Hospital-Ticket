import { useTranslation } from "react-i18next";
import { formatDateTime } from "../../utils/date";
import { getLocalizedClinicName } from "../../hooks/useClinic";

// Hidden on screen; the print stylesheet shows only this block.
// T55: date and time in the clinic timezone, the doctor, and the clinic phone
// to call to cancel or change (the QR opens the read-only ticket page).
function PrintableTicket({ payload }) {
  const { t, i18n } = useTranslation();
  if (!payload) return null;
  const language = (i18n.resolvedLanguage || i18n.language || "fr").split("-")[0];
  const clinicName = getLocalizedClinicName(payload.clinic?.name, language);
  const clinicPhone = payload.clinic?.phone;
  return (
    <section className="thermal-ticket" aria-label={t("scanner.printableTicket")}>
      {clinicName && <span>{clinicName}</span>}
      <strong>{payload.patient?.name}</strong>
      {payload.appointmentDate && (
        <span>{formatDateTime(payload.appointmentDate, i18n.language)}</span>
      )}
      <span>{payload.doctor?.name}</span>
      <span>{payload.barcodeToken}</span>
      {payload.barcodeImages?.code128 && (
        <img src={payload.barcodeImages.code128} alt={t("appointment.barcode")} />
      )}
      {payload.barcodeImages?.qr && (
        <img src={payload.barcodeImages.qr} alt={t("appointment.barcode")} />
      )}
      <span>{t("publicTicket.callToChange")}</span>
      {clinicPhone && <strong dir="ltr">{clinicPhone}</strong>}
    </section>
  );
}

export default PrintableTicket;
