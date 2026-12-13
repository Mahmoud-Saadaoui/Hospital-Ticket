import { useState } from "react";
import { Button, Card, Checkbox, Flex, Heading, Select, Table, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useUpdateClinicHours } from "../../hooks/useClinic";
import getApiError, { getApiErrorMessage } from "../../utils/apiError";
import {
  SLOT_DURATIONS_MINUTES,
  TIME_PATTERN,
  WEEKDAY_DISPLAY_ORDER,
  getUiLanguage,
  getWeekdayName,
} from "./scheduleUtils";

const DEFAULT_OPEN = "08:00";
const DEFAULT_CLOSE = "16:00";

// A closed day keeps its last times in the form, so reopening restores them.
const toForm = (hours = {}) => {
  const days = {};
  for (let weekday = 0; weekday < 7; weekday += 1) {
    const day = hours.weeklyHours?.find((entry) => entry.weekday === weekday);
    days[weekday] = {
      closed: Boolean(day?.closed),
      open: day?.open || DEFAULT_OPEN,
      close: day?.close || DEFAULT_CLOSE,
    };
  }
  return { days, duration: String(hours.defaultSlotDurationMinutes ?? 30) };
};

// Sent in weekday order 0..6, so the backend's `weeklyHours.<index>` is the weekday.
const toBody = (form) => ({
  weeklyHours: Object.keys(form.days)
    .map(Number)
    .sort((a, b) => a - b)
    .map((weekday) => {
      const day = form.days[weekday];
      return day.closed ? { weekday, closed: true } : { weekday, open: day.open, close: day.close };
    }),
  defaultSlotDurationMinutes: Number(form.duration),
});

const validateDay = (day) => {
  if (day.closed) return null;
  if (!TIME_PATTERN.test(day.open) || !TIME_PATTERN.test(day.close)) return "clinicHours.invalidTime";
  if (day.open >= day.close) return "clinicHours.openBeforeClose";
  return null;
};

const WeeklyHoursForm = ({ hours, onSaved }) => {
  const { t, i18n } = useTranslation();
  const language = getUiLanguage(i18n);
  const mutation = useUpdateClinicHours();
  const [form, setForm] = useState(() => toForm(hours));
  const [submitted, setSubmitted] = useState(false);

  const serverDayErrors = new Set();
  for (const { field } of getApiError(mutation.error).fieldErrors || []) {
    const match = /^weeklyHours\.(\d)$/.exec(field || "");
    if (match) serverDayErrors.add(Number(match[1]));
  }

  const dayError = (weekday) => {
    const local = submitted ? validateDay(form.days[weekday]) : null;
    if (local) return local;
    return serverDayErrors.has(weekday) ? "clinicHours.invalidDay" : null;
  };

  const setDay = (weekday, patch) =>
    setForm((current) => ({
      ...current,
      days: { ...current.days, [weekday]: { ...current.days[weekday], ...patch } },
    }));

  const submit = async (event) => {
    event.preventDefault();
    setSubmitted(true);
    mutation.reset();
    if (Object.values(form.days).some(validateDay)) return;
    try {
      const response = await mutation.mutateAsync(toBody(form));
      if (response?.data?.hours) setForm(toForm(response.data.hours));
      setSubmitted(false);
      onSaved?.(response?.data?.conflicts || []);
    } catch {
      // Shown from mutation.error.
    }
  };

  return (
    <Card mt="5">
      <Heading size="4" as="h2" mb="3">
        {t("clinicHours.weeklyTitle")}
      </Heading>
      <form onSubmit={submit} noValidate>
        <fieldset className="form-reset" disabled={mutation.isPending}>
          <Table.Root variant="surface" className="weekly-hours">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeaderCell>{t("clinicHours.weekday")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("clinicHours.closed")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("clinicHours.open")}</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>{t("clinicHours.close")}</Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {WEEKDAY_DISPLAY_ORDER.map((weekday) => {
                const day = form.days[weekday];
                const name = getWeekdayName(weekday, language);
                const error = dayError(weekday);
                return (
                  <Table.Row key={weekday} data-testid={`weekday-${weekday}`}>
                    <Table.RowHeaderCell>
                      <Text weight="medium">{name}</Text>
                      {error && (
                        <Text as="p" size="1" color="red" role="alert">
                          {t(error)}
                        </Text>
                      )}
                    </Table.RowHeaderCell>
                    <Table.Cell>
                      <Checkbox
                        checked={day.closed}
                        aria-label={t("clinicHours.closedFor", { day: name })}
                        onCheckedChange={(checked) => setDay(weekday, { closed: checked === true })}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <TextField.Root
                        type="time"
                        dir="ltr"
                        step={60}
                        value={day.open}
                        disabled={day.closed}
                        aria-label={t("clinicHours.openFor", { day: name })}
                        aria-invalid={error ? "true" : undefined}
                        onChange={(event) => setDay(weekday, { open: event.target.value })}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <TextField.Root
                        type="time"
                        dir="ltr"
                        step={60}
                        value={day.close}
                        disabled={day.closed}
                        aria-label={t("clinicHours.closeFor", { day: name })}
                        aria-invalid={error ? "true" : undefined}
                        onChange={(event) => setDay(weekday, { close: event.target.value })}
                      />
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table.Root>
          <Flex direction="column" gap="1" mt="4" className="form-field">
            <Text size="2" weight="medium" id="clinic-slot-duration">
              {t("clinicHours.slotDuration")}
            </Text>
            <Select.Root value={form.duration} onValueChange={(value) => setForm((c) => ({ ...c, duration: value }))}>
              <Select.Trigger aria-labelledby="clinic-slot-duration" />
              <Select.Content>
                {SLOT_DURATIONS_MINUTES.map((minutes) => (
                  <Select.Item key={minutes} value={String(minutes)}>
                    {t("clinicHours.minutes", { count: minutes })}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>
          <Flex mt="4" justify="end">
            <Button type="submit" loading={mutation.isPending}>
              {t("common.save")}
            </Button>
          </Flex>
        </fieldset>
      </form>
      {mutation.isSuccess && (
        <Text as="p" color="green" role="status" mt="3">
          {t("clinicHours.saved")}
        </Text>
      )}
      {mutation.error && (
        <Text as="p" color="red" role="alert" mt="3">
          {getApiErrorMessage(mutation.error, t("common.error"), t)}
        </Text>
      )}
    </Card>
  );
};

export default WeeklyHoursForm;
