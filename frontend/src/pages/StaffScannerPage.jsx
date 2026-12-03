import { useState } from "react";
import { Button, Card, Flex, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useCheckInAppointment, useResolveScan } from "../hooks/useScan";
import { getApiErrorMessage } from "../utils/apiError";

const StaffScannerPage = () => {
  const { t } = useTranslation();
  const [barcode, setBarcode] = useState("");
  const [appointment, setAppointment] = useState(null);
  const resolveMutation = useResolveScan();
  const checkInMutation = useCheckInAppointment();
  const error = resolveMutation.error || checkInMutation.error;

  const resolve = async (event) => {
    event.preventDefault();
    setAppointment(null);
    const response = await resolveMutation.mutateAsync(barcode);
    setAppointment(response?.data?.appointment || null);
  };

  const checkIn = async () => {
    const response = await checkInMutation.mutateAsync({
      appointmentId: appointment.appointmentId,
      barcode,
    });
    setAppointment(response?.data?.appointment || appointment);
  };

  return (
    <section className="page-container staff-scanner">
      <h1>{t("scanner.title")}</h1>
      <p>{t("scanner.description")}</p>
      <Card>
        <form onSubmit={resolve}>
          <Flex direction="column" gap="3">
            <TextField.Root
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              placeholder={t("scanner.placeholder")}
              aria-label={t("scanner.barcode")}
              required
              autoFocus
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
          </Flex>
        </Card>
      )}
    </section>
  );
};

export default StaffScannerPage;
