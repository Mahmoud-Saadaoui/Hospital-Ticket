import { Button, Card, Flex, Text } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "../../utils/date";
import { useCancelAppointment } from "../../hooks/useAppointments";
import { getApiErrorMessage } from "../../utils/apiError";
import { useResendTicket } from "../../hooks/useTicket";
import { getSpecialtyDisplayName } from "../../utils/specialtyUi";
import AppointmentTicket from "./AppointmentTicket";
import AppointmentStatusBadge from "./AppointmentStatusBadge";
import FormError from "../common/FormError";

// `isUpcoming` shows the ticket and its actions; past appointments are a summary.
// The cancel button follows the server's `canCancel` (owner cutoff, T03).
const AppointmentCard = ({ appointment, isUpcoming = false }) => {
  const { t, i18n } = useTranslation();
  const cancelMutation = useCancelAppointment();
  const resendMutation = useResendTicket();

  const handleCancel = async () => {
    if (!window.confirm(t("appointment.cancelConfirm"))) {
      return;
    }

    try {
      await cancelMutation.mutateAsync(appointment._id);
    } catch {
      // The mutation error is rendered below without exposing technical details.
    }
  };

  const handleResend = async () => {
    try {
      await resendMutation.mutateAsync(appointment._id);
    } catch {
      // Rendered below.
    }
  };

  return (
    <Card
      style={{
        backgroundColor: "var(--color-surface)",
        border: "1px solid var(--color-border)",
      }}
    >
      <Flex direction="column" gap="3" p="3">
        <Flex justify="between" align="start" gap="2">
          <Flex direction="column" gap="1">
            <Text size="4" weight="bold">
              {appointment.doctor?.fullName || t("doctor.fullName")}
            </Text>
            <Text color="gray">
              {appointment.doctor?.specialty
                ? getSpecialtyDisplayName(appointment.doctor.specialtyId, i18n.language) || appointment.doctor.specialty
                : t("doctor.specialty")}
            </Text>
          </Flex>
          <AppointmentStatusBadge status={appointment.status} />
        </Flex>

        <Text>
          {t("appointment.date")}:{" "}
          {formatDateTime(appointment.appointmentDate, i18n.language)}
        </Text>

        {isUpcoming && (
          <Flex direction="column" gap="2" align="start">
            <Text size="2" weight="bold">
              {t("appointment.ticket")}
            </Text>
            <AppointmentTicket appointment={appointment} size="compact" />
            <Button asChild variant="soft">
              <Link
                to={`/appointments/${appointment._id}`}
                state={{ appointment }}
              >
                {t("appointment.ticket")}
              </Link>
            </Button>
            <Button type="button" variant="soft" onClick={handleResend}>
              {t("appointment.resendTicket")}
            </Button>
            {resendMutation.error && (
              <Text color="red">
                {getApiErrorMessage(resendMutation.error, t("common.error"), t)}
              </Text>
            )}
            {cancelMutation.isError && (
              <FormError>
                {getApiErrorMessage(cancelMutation.error, t("errors.generic"), t)}
              </FormError>
            )}
            {appointment.canCancel ? (
              <Button
                type="button"
                color="red"
                variant="soft"
                onClick={handleCancel}
                disabled={cancelMutation.isPending}
                aria-busy={cancelMutation.isPending}
              >
                {cancelMutation.isPending
                  ? t("common.loading")
                  : t("appointment.cancel")}
              </Button>
            ) : (
              appointment.status === "booked" && (
                <Text size="2" color="gray">
                  {t("appointment.cancelClosed")}
                </Text>
              )
            )}
          </Flex>
        )}
      </Flex>
    </Card>
  );
};

export default AppointmentCard;
