import { useState } from "react";
import { Button, Card, Flex, Text } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useAuth from "../../hooks/useAuth";
import { useCreateAppointment } from "../../hooks/useAppointments";
import { isSlotConflict, useRefreshAvailability } from "../../hooks/useAvailability";
import { getApiErrorMessage } from "../../utils/apiError";
import LoadingButton from "../common/LoadingButton";
import AppointmentTicket from "./AppointmentTicket";
import SlotPicker from "./SlotPicker";
import FormError from "../common/FormError";

const AppointmentBookingForm = ({ doctorId }) => {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const createAppointment = useCreateAppointment();
  const refreshAvailability = useRefreshAvailability();
  const [selectedSlot, setSelectedSlot] = useState("");
  const [successAppointment, setSuccessAppointment] = useState(null);

  if (!isAuthenticated) {
    return (
      <Card
        style={{
          backgroundColor: "var(--color-surface-muted)",
          border: "1px solid var(--color-border)",
        }}
      >
        <Flex direction="column" gap="3" p="4">
          <Text>{t("auth.loginTitle")}</Text>
          <Button asChild>
            <Link to="/login">{t("header.login")}</Link>
          </Button>
        </Flex>
      </Card>
    );
  }

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!selectedSlot) {
      return;
    }

    setSuccessAppointment(null);

    try {
      const response = await createAppointment.mutateAsync({
        doctorId,
        appointmentDate: selectedSlot,
      });
      setSuccessAppointment(response?.data?.appointment ?? null);
      setSelectedSlot("");
    } catch (error) {
      // The mutation error is rendered below without exposing technical details.
      if (isSlotConflict(error)) {
        setSelectedSlot("");
        refreshAvailability(doctorId);
      }
    }
  };

  return (
    <Card
      style={{
        backgroundColor: "var(--color-surface)",
        border: "1px solid var(--color-border)",
      }}
    >
      <Flex direction="column" gap="4" p="4">
        <Text size="5" weight="bold">
          {t("patient.bookAppointment")}
        </Text>

        <form onSubmit={handleSubmit}>
          <Flex direction="column" gap="4">
            <SlotPicker
              doctorId={doctorId}
              value={selectedSlot}
              onChange={(slot) => {
                setSelectedSlot(slot);
                if (slot) createAppointment.reset?.();
              }}
            />

            {createAppointment.isError && (
              <FormError>
                {getApiErrorMessage(
                  createAppointment.error,
                  t("errors.generic"),
                  t
                )}
              </FormError>
            )}

            <LoadingButton
              type="submit"
              disabled={!selectedSlot}
              loading={createAppointment.isPending}
            >
              {t("appointment.book")}
            </LoadingButton>
          </Flex>
        </form>

        {successAppointment && (
          <Card
            role="status"
            style={{
              backgroundColor: "var(--color-surface-muted)",
              border: "1px solid var(--color-border)",
            }}
          >
            <Flex direction="column" gap="3" p="3">
              <Text weight="bold">{t("common.success")}</Text>
              <AppointmentTicket appointment={successAppointment} />
            </Flex>
          </Card>
        )}
      </Flex>
    </Card>
  );
};

export default AppointmentBookingForm;
