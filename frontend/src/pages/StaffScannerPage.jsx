import { useRef, useState } from "react";
import { Badge, Button, Callout, Card, Flex, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useCheckInAppointment, useResolveScan } from "../hooks/useScan";
import { usePrintAppointment } from "../hooks/usePrint";
import { useSpecialties } from "../hooks/useSpecialties";
import getApiError, { getApiErrorMessage } from "../utils/apiError";
import { getStatusColor } from "../utils/appointmentStatus";
import { formatDate, formatDateTime, getClinicDateKey } from "../utils/date";
import { getSpecialtyDisplayName } from "../utils/specialtyUi";
import CameraScanner from "../components/scanner/CameraScanner";
import CompleteDialog from "../components/workspace/CompleteDialog";
import {
  isCameraScannerEnabled,
  normalizeScannerInput,
} from "../utils/scanner";
import FormError from "../components/common/FormError";

const NOT_FOUND_CODES = new Set(["APPOINTMENT_NOT_FOUND", "INVALID_BARCODE"]);

const isClinicToday = (value) => {
  const key = getClinicDateKey(value);
  return Boolean(key) && key === getClinicDateKey(new Date());
};

const StaffScannerPage = () => {
  const { t, i18n } = useTranslation();
  const [barcode, setBarcode] = useState("");
  const [scannedCode, setScannedCode] = useState("");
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
  const [completeOpen, setCompleteOpen] = useState(false);
  const specialtiesQuery = useSpecialties(undefined, false);
  const specialties = specialtiesQuery.data?.data?.specialties || [];
  const error = resolveMutation.error || checkInMutation.error;
  const errorMessage = !error
    ? null
    : resolveMutation.error && NOT_FOUND_CODES.has(getApiError(error).code)
      ? t("scanner.notFound")
      : getApiErrorMessage(error, t("common.error"), t);

  const specialtyName = (specialtyId) => {
    if (!specialtyId) return "";
    const match = specialties.find((item) => String(item._id) === String(specialtyId));
    return match ? getSpecialtyDisplayName(match, i18n.language) : "";
  };

  const readyForNextScan = () => {
    setBarcode("");
    inputRef.current?.focus();
  };

  const resolveCode = async (value) => {
    const normalizedBarcode = normalizeScannerInput(value);
    if (!normalizedBarcode) {
      resolveMutation.reset();
      return;
    }
    setAppointment(null);
    checkInMutation.reset();
    try {
      const response = await resolveMutation.mutateAsync(normalizedBarcode);
      setAppointment(response?.data?.appointment || null);
      setScannedCode(normalizedBarcode);
      readyForNextScan();
    } catch {
      // The error is shown from resolveMutation.error.
    }
  };

  const resolve = (event) => {
    event.preventDefault();
    return resolveCode(barcode);
  };

  const onCameraDetected = (value) => {
    if (resolveMutation.isPending) return;
    setBarcode(value);
    resolveCode(value);
  };

  const checkIn = async () => {
    try {
      const response = await checkInMutation.mutateAsync({
        appointmentId: appointment.appointmentId,
        barcode: scannedCode,
      });
      setAppointment(response?.data?.appointment || appointment);
      readyForNextScan();
    } catch {
      // The error is shown from checkInMutation.error.
    }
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
      {cameraEnabled && !manualMode && <CameraScanner onDetected={onCameraDetected} />}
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
      {errorMessage && (
        <FormError>
          {errorMessage}
        </FormError>
      )}
      {appointment && (
        <Card mt="4" aria-label={t("scanner.resultTitle")}>
          <Flex direction="column" gap="2">
            <Flex justify="between" align="center" gap="2" wrap="wrap">
              <Text weight="bold" size="4">{appointment.patient?.name}</Text>
              <Badge color={getStatusColor(appointment.status)} size="2">
                {t(`appointment.status.${appointment.status}`)}
              </Badge>
            </Flex>
            <dl className="scan-result__details">
              <dt>{t("scanner.dateTime")}</dt>
              <dd>{formatDateTime(appointment.appointmentDate, i18n.language) || "—"}</dd>
              <dt>{t("scanner.doctor")}</dt>
              <dd>{appointment.doctor?.name || "—"}</dd>
              <dt>{t("scanner.specialty")}</dt>
              <dd>{specialtyName(appointment.doctor?.specialty) || "—"}</dd>
              <dt>{t("scanner.phone")}</dt>
              <dd><span dir="ltr">{appointment.patient?.phone || "—"}</span></dd>
            </dl>
            {appointment.status === "booked" &&
              (isClinicToday(appointment.appointmentDate) ? (
                <Button type="button" onClick={checkIn} disabled={checkInMutation.isPending}>
                  {t("scanner.checkIn")}
                </Button>
              ) : (
                <Callout.Root color="orange" role="status">
                  <Callout.Text>
                    {t("scanner.notToday", {
                      date: formatDate(appointment.appointmentDate, i18n.language, {
                        dateStyle: "full",
                      }),
                    })}
                  </Callout.Text>
                </Callout.Root>
              ))}
            {appointment.status === "checked_in" && (
              <Button type="button" onClick={() => setCompleteOpen(true)}>
                {t("scanner.complete")}
              </Button>
            )}
            <Button type="button" variant="soft" onClick={printTicket}>
              {t("scanner.print")}
            </Button>
          </Flex>
        </Card>
      )}
      {completeOpen && appointment && (
        <CompleteDialog
          appointment={{
            id: appointment.appointmentId,
            patientName: appointment.patient?.name,
            doctorId: appointment.doctor?.id ? String(appointment.doctor.id) : "",
            specialtyId: appointment.doctor?.specialty ? String(appointment.doctor.specialty) : "",
          }}
          onCompleted={() =>
            setAppointment((current) => (current ? { ...current, status: "completed" } : current))
          }
          onClose={() => {
            setCompleteOpen(false);
            readyForNextScan();
          }}
        />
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
