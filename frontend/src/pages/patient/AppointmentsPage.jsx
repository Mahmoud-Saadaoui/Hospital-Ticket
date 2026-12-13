import { Card, Container, Flex, Heading, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import AppointmentCard from "../../components/appointments/AppointmentCard";
import ClaimWalkInBanner from "../../components/appointments/ClaimWalkInBanner";
import { useMyAppointments } from "../../hooks/useAppointments";
import { getApiErrorMessage } from "../../utils/apiError";

const AppointmentSection = ({ title, emptyText, appointments, isUpcoming }) => (
  <Flex direction="column" gap="3" asChild>
    <section>
      <Heading size="5" as="h2">
        {title}
      </Heading>
      {appointments.length === 0 ? (
        <Text color="gray">{emptyText}</Text>
      ) : (
        <div className="responsive-grid">
          {appointments.map((appointment) => (
            <AppointmentCard
              key={appointment._id}
              appointment={appointment}
              isUpcoming={isUpcoming}
            />
          ))}
        </div>
      )}
    </section>
  </Flex>
);

const AppointmentsPage = () => {
  const { t } = useTranslation();
  const appointmentsQuery = useMyAppointments();
  const upcoming = appointmentsQuery.data?.data?.upcoming ?? [];
  const past = appointmentsQuery.data?.data?.past ?? [];

  return (
    <Container size="4" py={{ initial: "6", sm: "8" }}>
      <Flex direction="column" gap="6">
        <Heading size={{ initial: "7", sm: "8" }} as="h1">
          {t("patient.myAppointments")}
        </Heading>

        <ClaimWalkInBanner />

        {appointmentsQuery.isLoading && (
          <Text role="status" aria-live="polite">
            {t("common.loading")}
          </Text>
        )}

        {appointmentsQuery.isError && (
          <Card role="alert">
            <Text color="red">
              {getApiErrorMessage(appointmentsQuery.error, t("errors.generic"), t)}
            </Text>
          </Card>
        )}

        {appointmentsQuery.isSuccess && (
          <>
            <AppointmentSection
              title={t("appointment.upcoming")}
              emptyText={t("appointment.noUpcoming")}
              appointments={upcoming}
              isUpcoming
            />
            <AppointmentSection
              title={t("appointment.past")}
              emptyText={t("appointment.noPast")}
              appointments={past}
            />
          </>
        )}
      </Flex>
    </Container>
  );
};

export default AppointmentsPage;
