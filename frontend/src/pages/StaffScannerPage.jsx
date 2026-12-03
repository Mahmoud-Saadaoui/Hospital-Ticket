import { useRef, useState } from "react";
import { Button, Card, Flex, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useCheckInAppointment, useResolveScan } from "../hooks/useScan";
import { usePrintAppointment } from "../hooks/usePrint";
import { getApiErrorMessage } from "../utils/apiError";
import {
  isCameraScannerEnabled,
  normalizeScannerInput,
} from "../utils/scanner";

const StaffScannerPage = () => {
  const { t } = useTranslation();
  const [barcode, setBarcode] = useState("");
  const [appointment, setAppointment] = useState(null);
  const [manualMode, setManualMode] = useState(true);
  const inputRef = useRef(null);
  const cameraEnabled = isCameraScannerEnabled(
    import.meta.env.VITE_CAMERA_SCANNER
  );
  const resolveMutation = useResolveScan();
  const checkInMutation = useCheckInAppointment();
  const printMutation = usePrintAppointment();
  const [printPayload, setPrintPayload] = useState(null);
  const error = resolveMutation.error || checkInMutation.error;

  const resolve = async (event) => {
    event.preventDefault();
    const normalizedBarcode = normalizeScannerInput(barcode);
    if (!normalizedBarcode) {
      resolveMutation.reset();
      return;
    }
    setAppointment(null);
    const response = await resolveMutation.mutateAsync(normalizedBarcode);
    setAppointment(response?.data?.appointment || null);
  };

  const checkIn = async () => {
    const response = await checkInMutation.mutateAsync({
      appointmentId: appointment.appointmentId,
      barcode,
    });
    setAppointment(response?.data?.appointment || appointment);
  };

  const printTicket = async () => {
    const response = await printMutation.mutateAsync({
      appointmentId: appointment.appointmentId,
      reason: "Reception print",
    });
    setPrintPayload(response?.data?.print || null);
    window.setTimeout(() => window.print(), 0);
  };

  return (
    <section className="page-container staff-scanner">
      <h1>{t("scanner.title")}</h1>
      <p>{t("scanner.description")}</p>
      <Flex gap="2" mb="3" wrap="wrap">
        <Button
          type="button"
          variant={manualMode ? "solid" : "soft"}
          onClick={() => {
            setManualMode(true);
            inputRef.current?.focus();
          }}
        >
          {t("scanner.manualFallback")}
        </Button>
        {cameraEnabled ? (
          <Button
            type="button"
            variant={manualMode ? "soft" : "solid"}
            onClick={() => setManualMode(false)}
          >
            {t("scanner.camera")}
          </Button>
        ) : (
          <Text color="gray">{t("scanner.cameraDisabled")}</Text>
        )}
      </Flex>
      <Card>
        <form onSubmit={resolve}>
          <Flex direction="column" gap="3">
            <TextField.Root
              ref={inputRef}
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              placeholder={t("scanner.placeholder")}
              aria-label={t("scanner.barcode")}
              required
              autoFocus
              disabled={!manualMode}
            />
            <Button type="submit" disabled={resolveMutation.isPending}>
              {t("scanner.resolve")}
            </Button>
          </Flex>
        </form>
      </Card>
      {error && (
        <Text color="red" role="alert">
          {getApiErrorMessage(error, t("common.error"), t)}
        </Text>
      )}
      {appointment && (
        <Card mt="4">
          <Flex direction="column" gap="2">
            <Text weight="bold">{appointment.patient?.name}</Text>
            <Text>{appointment.doctor?.name}</Text>
            <Text>{t(`appointment.status.${appointment.status}`)}</Text>
            {appointment.status === "booked" && (
              <Button type="button" onClick={checkIn} disabled={checkInMutation.isPending}>
                {t("scanner.checkIn")}
              </Button>
            )}
            <Button type="button" variant="soft" onClick={printTicket}>
              {t("scanner.print")}
            </Button>
          </Flex>
        </Card>
      )}
      {printPayload && (
        <section className="thermal-ticket" aria-label={t("scanner.printableTicket")}>
          <strong>{printPayload.patient?.name}</strong>
          <span>{printPayload.doctor?.name}</span>
          <span>{printPayload.barcodeToken}</span>
          {printPayload.barcodeImages?.code128 && (
            <img src={printPayload.barcodeImages.code128} alt={t("appointment.barcode")} />
          )}
          {printPayload.barcodeImages?.qr && (
            <img src={printPayload.barcodeImages.qr} alt={t("appointment.barcode")} />
          )}
        </section>
      )}
    </section>
  );
};

export default StaffScannerPage;
