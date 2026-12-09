import { Callout, Card, Heading, Table, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import AppointmentStatusBadge from "../appointments/AppointmentStatusBadge";
import { formatDateTime } from "../../utils/date";
import { getUiLanguage } from "./scheduleUtils";

// Booked appointments that the saved hours, closures, doctor schedule or
// absences no longer allow.
// `conflicts` is null until something is saved. Nothing is moved or cancelled.
const ScheduleConflicts = ({ conflicts, hint }) => {
  const { t, i18n } = useTranslation();
  if (!conflicts) return null;
  const language = getUiLanguage(i18n);

  if (conflicts.length === 0) {
    return (
      <Callout.Root color="green" mt="5" role="status">
        <Callout.Text>{t("clinicHours.noConflicts")}</Callout.Text>
      </Callout.Root>
    );
  }

  return (
    <Card mt="5" data-testid="schedule-conflicts">
      <Heading size="4" as="h2" mb="2">
        {t("clinicHours.conflictsTitle", { count: conflicts.length })}
      </Heading>
      <Text as="p" size="2" color="gray" mb="3">
        {hint || t("clinicHours.conflictsHint")}
      </Text>
      <Table.Root variant="surface">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell>{t("clinicHours.conflictDate")}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{t("clinicHours.conflictReason")}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{t("clinicHours.conflictStatus")}</Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {conflicts.map((conflict) => (
            <Table.Row key={conflict.appointmentId}>
              <Table.Cell>{formatDateTime(conflict.appointmentDateUtc, language)}</Table.Cell>
              <Table.Cell>{t(`clinicHours.reason.${conflict.reason}`)}</Table.Cell>
              <Table.Cell>
                <AppointmentStatusBadge status={conflict.status} />
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Card>
  );
};

export default ScheduleConflicts;
