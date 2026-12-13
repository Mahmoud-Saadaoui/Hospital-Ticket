import { Badge, Card, Container, Flex, Heading, Text } from "@radix-ui/themes";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePublicTicket } from "../hooks/usePublicTicket";
import { getLocalizedClinicName, useClinic } from "../hooks/useClinic";
import { getStatusColor } from "../utils/appointmentStatus";
import { formatDateTime } from "../utils/date";
import getApiError, { getApiErrorMessage } from "../utils/apiError";
import FormError from "../components/common/FormError";

// T55: what the holder of a printed ticket can see. Read-only on purpose:
// cancelling or changing stays at the desk or by phone.
const PublicTicketPage = () => {
  const { token } = useParams();
  const { t, i18n } = useTranslation();
  const language = (i18n.resolvedLanguage || i18n.language || "fr").split("-")[0];
  const ticketQuery = usePublicTicket(token);
  const { data: clinic } = useClinic();
  const ticket = ticketQuery.data;

  // A cancelled or anonymized ticket carries no clinic data; the public
  // clinic settings still give the number to call.
  const clinicName = getLocalizedClinicName(
    ticket?.clinic?.name || clinic?.name,
    language,
    clinic?.defaultLanguage
  );
  const clinicPhone = ticket?.clinic?.phone || clinic?.contact?.phone || "";

  let body;
  if (ticketQuery.isPending) {
    body = <Text role="status">{t("common.loading")}</Text>;
  } else if (ticketQuery.isError) {
    const notFound = getApiError(ticketQuery.error).code === "APPOINTMENT_NOT_FOUND";
    body = (
      <FormError>
        {notFound
          ? t("publicTicket.notFound")
          : getApiErrorMessage(ticketQuery.error, t("errors.generic"), t)}
      </FormError>
    );
  } else {
    body = (
      <Card aria-label={t("publicTicket.title")}>
        <Flex direction="column" gap="3">
          <Flex justify="between" align="center" gap="2" wrap="wrap">
            <Text weight="bold" size="4">
              {ticket?.patient?.firstName || t("publicTicket.appointment")}
            </Text>
            {ticket?.status && (
              <Badge color={getStatusColor(ticket.status)} size="2">
                {t(`appointment.status.${ticket.status}`)}
              </Badge>
            )}
          </Flex>
          {ticket?.appointmentDate && (
            <dl className="scan-result__details">
              <dt>{t("scanner.dateTime")}</dt>
              <dd>{formatDateTime(ticket.appointmentDate, i18n.language)}</dd>
              <dt>{t("scanner.doctor")}</dt>
              <dd>{ticket.doctor?.name || "—"}</dd>
            </dl>
          )}
        </Flex>
      </Card>
    );
  }

  return (
    <Container size="1" py="6" px="4">
      <Flex direction="column" gap="4">
        <Heading as="h1" size="6">{t("publicTicket.title")}</Heading>
        {clinicName && <Text color="gray">{clinicName}</Text>}
        {body}
        <Text size="2">
          {t("publicTicket.callToChange")}
          {clinicPhone && (
            <>
              {" "}
              <a href={`tel:${clinicPhone.replace(/[^+\d]/g, "")}`} dir="ltr">
                {clinicPhone}
              </a>
            </>
          )}
        </Text>
      </Flex>
    </Container>
  );
};

export default PublicTicketPage;
