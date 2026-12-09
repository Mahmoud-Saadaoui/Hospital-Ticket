import { Button, Card, Container, Flex, Heading, Text } from "@radix-ui/themes";
import { Link, useLocation, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMyAppointments } from "../../hooks/useAppointments";
import { formatDateTime } from "../../utils/date";
import { getApiErrorMessage } from "../../utils/apiError";
import { getSpecialtyDisplayName } from "../../utils/specialtyUi";
import { useResendTicket } from "../../hooks/useTicket";
import AppointmentTicket from "../../components/appointments/AppointmentTicket";
import AppointmentStatusBadge from "../../components/appointments/AppointmentStatusBadge";

const AppointmentDetailsPage = () => {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const location = useLocation();
  const appointmentFromState = location.state?.appointment;
  const appointmentsQuery = useMyAppointments({ enabled: !appointmentFromState });
  const lists = appointmentsQuery.data?.data;
  const appointment =
    appointmentFromState ||
    [...(lists?.upcoming ?? []), ...(lists?.past ?? [])].find(
      (item) => item._id === id
    );
  const resendMutation = useResendTicket();

  if (appointmentsQuery.isLoading && !appointmentFromState) {
    return (
      <Container size="2" py="9">
        <Text role="status" aria-live="polite">
          {t("common.loading")}
        </Text>
      </Container>
    );
  }

  if (!appointment) {
    const errorMessage = appointmentsQuery.error
      ? getApiErrorMessage(appointmentsQuery.error, t("errors.generic"), t)
      : "";

    return (
      <Container size="2" py="9">
        <Card role={errorMessage ? "alert" : undefined}>
          <Flex direction="column" gap="4" p="4">
            <Heading size="6" as="h1">
              {t("common.empty")}
            </Heading>
            <Text color={errorMessage ? "red" : "gray"}>
              {errorMessage || t("appointment.notFound")}
            </Text>
            <Link to="/appointments">{t("patient.myAppointments")}</Link>
          </Flex>
        </Card>
      </Container>
    );
  }

  return (
    <Container size="2" py={{ initial: "6", sm: "9" }}>
      <Flex direction="column" gap="5">
        <Heading size={{ initial: "7", sm: "8" }} as="h1">
          {t("appointment.ticket")}
        </Heading>

        <Card
          style={{
            backgroundColor: "var(--color-surface)",
            border: "1px solid var(--color-border)",
          }}
        >
          <Flex direction="column" gap="4" p="4">
            <Text size="4" weight="bold">
              {appointment.doctor?.fullName || t("doctor.fullName")}
            </Text>
            <Text color="gray">
              {appointment.doctor?.specialty
                ? getSpecialtyDisplayName(appointment.doctor.specialtyId, i18n.language) || appointment.doctor.specialty
                : t("doctor.specialty")}
            </Text>
            <Text>
              {t("appointment.date")}:{" "}
              {formatDateTime(appointment.appointmentDate, i18n.language)}
            </Text>
            <Flex gap="2" align="center">
              <Text color="gray">{t("appointment.status.label")}:</Text>
              <AppointmentStatusBadge status={appointment.status} />
            </Flex>
            <AppointmentTicket appointment={appointment} />
            <Button
              type="button"
              variant="soft"
              onClick={() => resendMutation.mutate(appointment._id)}
            >
              {t("appointment.resendTicket")}
            </Button>
            {resendMutation.error && (
              <Text color="red">
                {getApiErrorMessage(resendMutation.error, t("common.error"), t)}
              </Text>
            )}
          </Flex>
        </Card>
      </Flex>
    </Container>
  );
};

export default AppointmentDetailsPage;
