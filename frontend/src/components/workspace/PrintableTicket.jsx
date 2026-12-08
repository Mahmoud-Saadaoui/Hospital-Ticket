import { useTranslation } from "react-i18next";

// Hidden on screen; the print stylesheet shows only this block.
function PrintableTicket({ payload }) {
  const { t } = useTranslation();
  if (!payload) return null;
  return (
    <section className="thermal-ticket" aria-label={t("scanner.printableTicket")}>
      <strong>{payload.patient?.name}</strong>
      <span>{payload.doctor?.name}</span>
      <span>{payload.barcodeToken}</span>
      {payload.barcodeImages?.code128 && (
        <img src={payload.barcodeImages.code128} alt={t("appointment.barcode")} />
      )}
      {payload.barcodeImages?.qr && (
        <img src={payload.barcodeImages.qr} alt={t("appointment.barcode")} />
      )}
    </section>
  );
}

export default PrintableTicket;
