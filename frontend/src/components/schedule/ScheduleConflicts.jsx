import { useState } from "react";
import {
  AlertDialog,
  Button,
  Callout,
  Card,
  Checkbox,
  Flex,
  Heading,
  Table,
  Text,
  TextField,
} from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import AppointmentStatusBadge from "../appointments/AppointmentStatusBadge";
import { formatDateTime } from "../../utils/date";
import { getApiErrorMessage, getErrorCodeMessage } from "../../utils/apiError";
import { useBulkCancel } from "../../hooks/useWorkspace";
import { getUiLanguage } from "./scheduleUtils";

const REASON_MAX_LENGTH = 500;
const CANCELLABLE = new Set(["booked", "checked_in"]);

// Booked appointments that the saved hours, closures, doctor schedule or
// absences no longer allow. Nothing is cancelled automatically: staff pick
// rows and cancel them together (T41); each patient gets the T38 email, and
// each row that fails shows its own error.
// `conflicts` is null until something is saved. Rows:
// {appointmentId, appointmentDateUtc, status, reason, patientName?, doctorName?}
const ScheduleConflicts = ({ conflicts, hint, title, hideWhenEmpty = false }) => {
  const { t, i18n } = useTranslation();
  const bulkCancel = useBulkCancel();
  const [selected, setSelected] = useState(() => new Set());
  const [reason, setReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  // appointmentId -> { ok, code } from the last bulk cancel.
  const [results, setResults] = useState(() => new Map());
  const [summary, setSummary] = useState(null);
  const [requestError, setRequestError] = useState(null);

  if (!conflicts) return null;
  if (conflicts.length === 0) {
    if (hideWhenEmpty && !summary) return null;
    return (
      <Callout.Root color="green" mt="5" role="status">
        <Callout.Text>
          {summary ? t("conflicts.resultSummary", summary) : t("clinicHours.noConflicts")}
        </Callout.Text>
      </Callout.Root>
    );
  }

  const language = getUiLanguage(i18n);
  const statusOf = (row) => (results.get(row.appointmentId)?.ok ? "cancelled" : row.status);
  const selectable = conflicts.filter((row) => CANCELLABLE.has(statusOf(row)));
  const chosen = selectable.filter((row) => selected.has(row.appointmentId));
  const allChosen = selectable.length > 0 && chosen.length === selectable.length;
  const showPatient = conflicts.some((row) => row.patientName !== undefined);
  const showDoctor = conflicts.some((row) => row.doctorName !== undefined);

  const toggle = (id, checked) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  const toggleAll = (checked) =>
    setSelected(checked ? new Set(selectable.map((row) => row.appointmentId)) : new Set());

  const submit = async () => {
    setRequestError(null);
    try {
      const response = await bulkCancel.mutateAsync({
        ids: chosen.map((row) => row.appointmentId),
        reason: reason.trim() || undefined,
      });
      const data = response?.data || {};
      setResults((current) => {
        const next = new Map(current);
        for (const item of data.results || []) next.set(item.id, item);
        return next;
      });
      setSummary({ cancelled: data.cancelled ?? 0, failed: data.failed ?? 0 });
      setSelected(new Set());
      setReason("");
    } catch (error) {
      setRequestError(getApiErrorMessage(error, t("errors.generic"), t));
    } finally {
      setConfirmOpen(false);
    }
  };

  return (
    <Card mt="5" data-testid="schedule-conflicts">
      <Heading size="4" as="h2" mb="2">
        {title || t("clinicHours.conflictsTitle", { count: conflicts.length })}
      </Heading>
      <Text as="p" size="2" color="gray" mb="3">
        {hint || t("clinicHours.conflictsHint")}
      </Text>

      {summary && (
        <Callout.Root color={summary.failed ? "orange" : "green"} mb="3" role="status">
          <Callout.Text>{t("conflicts.resultSummary", summary)}</Callout.Text>
        </Callout.Root>
      )}
      {requestError && (
        <Callout.Root color="red" mb="3" role="alert">
          <Callout.Text>{requestError}</Callout.Text>
        </Callout.Root>
      )}

      <div className="responsive-table">
        <Table.Root variant="surface">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeaderCell>
                <Checkbox
                  aria-label={t("conflicts.selectAll")}
                  checked={allChosen}
                  disabled={selectable.length === 0}
                  onCheckedChange={(checked) => toggleAll(checked === true)}
                />
              </Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>{t("clinicHours.conflictDate")}</Table.ColumnHeaderCell>
              {showPatient && <Table.ColumnHeaderCell>{t("conflicts.patient")}</Table.ColumnHeaderCell>}
              {showDoctor && <Table.ColumnHeaderCell>{t("conflicts.doctor")}</Table.ColumnHeaderCell>}
              <Table.ColumnHeaderCell>{t("clinicHours.conflictReason")}</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>{t("clinicHours.conflictStatus")}</Table.ColumnHeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {conflicts.map((row) => {
              const date = formatDateTime(row.appointmentDateUtc, language);
              const result = results.get(row.appointmentId);
              const status = statusOf(row);
              return (
                <Table.Row key={row.appointmentId} data-testid={`conflict-${row.appointmentId}`}>
                  <Table.Cell>
                    <Checkbox
                      aria-label={t("conflicts.selectRow", { date })}
                      checked={selected.has(row.appointmentId) && CANCELLABLE.has(status)}
                      disabled={!CANCELLABLE.has(status)}
                      onCheckedChange={(checked) => toggle(row.appointmentId, checked === true)}
                    />
                  </Table.Cell>
                  <Table.Cell>{date}</Table.Cell>
                  {showPatient && <Table.Cell>{row.patientName || "—"}</Table.Cell>}
                  {showDoctor && <Table.Cell>{row.doctorName || "—"}</Table.Cell>}
                  <Table.Cell>{t(`clinicHours.reason.${row.reason}`)}</Table.Cell>
                  <Table.Cell>
                    <Flex direction="column" gap="1">
                      <AppointmentStatusBadge status={status} />
                      {result && !result.ok && (
                        <Text size="1" color="red" role="alert">
                          {getErrorCodeMessage(result.code, t)}
                        </Text>
                      )}
                    </Flex>
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Root>
      </div>

      <Flex gap="3" mt="3" align="end" wrap="wrap">
        <Text as="label" className="form-field" size="2" weight="medium">
          {t("conflicts.reasonLabel")}
          <TextField.Root
            value={reason}
            maxLength={REASON_MAX_LENGTH}
            placeholder={t("conflicts.reasonPlaceholder")}
            onChange={(event) => setReason(event.target.value)}
          />
        </Text>
        <Button
          color="red"
          disabled={chosen.length === 0 || bulkCancel.isPending}
          onClick={() => setConfirmOpen(true)}
        >
          {t("conflicts.cancelSelected", { count: chosen.length })}
        </Button>
      </Flex>

      <AlertDialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialog.Content maxWidth="440px">
          <AlertDialog.Title>{t("conflicts.confirmTitle", { count: chosen.length })}</AlertDialog.Title>
          <AlertDialog.Description size="2">{t("conflicts.confirmText")}</AlertDialog.Description>
          <Flex gap="2" justify="end" mt="4">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray">
                {t("conflicts.keep")}
              </Button>
            </AlertDialog.Cancel>
            <Button color="red" disabled={bulkCancel.isPending} onClick={submit}>
              {t("conflicts.confirm")}
            </Button>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </Card>
  );
};

export default ScheduleConflicts;
