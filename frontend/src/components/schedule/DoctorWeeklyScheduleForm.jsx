import { useState } from "react";
import { Button, Card, Flex, Heading, Select, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useUpdateDoctorSchedule } from "../../hooks/useDoctors";
import { getApiErrorMessage } from "../../utils/apiError";
import {
  SLOT_DURATIONS_MINUTES,
  TIME_PATTERN,
  WEEKDAY_DISPLAY_ORDER,
  getUiLanguage,
  getWeekdayName,
} from "./scheduleUtils";

const CLINIC_DEFAULT = "default";
let nextKey = 0;
const newKey = () => `i${(nextKey += 1)}`;

// Form state: intervals grouped by weekday, each with a stable React key.
const toForm = (schedule = {}) => {
  const days = {};
  for (let weekday = 0; weekday < 7; weekday += 1) days[weekday] = [];
  for (const { weekday, start, end } of schedule.weeklySchedule || []) {
    days[weekday]?.push({ key: newKey(), start, end });
  }
  const duration = schedule.slotDurationMinutes;
  return { days, duration: duration ? String(duration) : CLINIC_DEFAULT };
};

const toBody = (form) => ({
  weeklySchedule: Object.keys(form.days)
    .map(Number)
    .sort((a, b) => a - b)
    .flatMap((weekday) =>
      form.days[weekday].map(({ start, end }) => ({ weekday, start, end }))
    ),
  slotDurationMinutes: form.duration === CLINIC_DEFAULT ? null : Number(form.duration),
});

// First problem of a day, as a translation key: format, order, then overlap.
const validateDay = (intervals) => {
  for (const { start, end } of intervals) {
    if (!TIME_PATTERN.test(start) || !TIME_PATTERN.test(end)) return "doctorSchedule.invalidTime";
    if (start >= end) return "doctorSchedule.startBeforeEnd";
  }
  const sorted = [...intervals].sort((a, b) => (a.start < b.start ? -1 : 1));
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].start < sorted[i - 1].end) return "errors.scheduleOverlap";
  }
  return null;
};

// The weekdays named in a SCHEDULE_OUTSIDE_CLINIC_HOURS or SCHEDULE_OVERLAP reply.
const getServerErrorDays = (error) => {
  const payload = error?.response?.data?.data;
  const intervals = Array.isArray(payload?.intervals) ? payload.intervals : [];
  const message =
    payload?.code === "SCHEDULE_OVERLAP" ? "errors.scheduleOverlap" : "errors.scheduleOutsideClinicHours";
  return new Map(intervals.map((interval) => [interval.weekday, message]));
};

const clinicDayText = (day, t) =>
  !day || day.closed
    ? t("doctorSchedule.clinicClosed")
    : t("doctorSchedule.clinicHours", { open: day.open, close: day.close });

// A doctor's weekly intervals (several per weekday, inside the clinic hours)
// and an optional slot-duration override.
const DoctorWeeklyScheduleForm = ({ doctorId, schedule, clinicHours, onSaved }) => {
  const { t, i18n } = useTranslation();
  const language = getUiLanguage(i18n);
  const mutation = useUpdateDoctorSchedule(doctorId);
  const [form, setForm] = useState(() => toForm(schedule));
  const [submitted, setSubmitted] = useState(false);

  const clinicDays = new Map((clinicHours?.weeklyHours || []).map((day) => [day.weekday, day]));
  const clinicDefault = clinicHours?.defaultSlotDurationMinutes;
  const serverErrors = getServerErrorDays(mutation.error);

  const dayError = (weekday) =>
    (submitted && validateDay(form.days[weekday])) || serverErrors.get(weekday) || null;

  const setDay = (weekday, update) =>
    setForm((current) => ({
      ...current,
      days: { ...current.days, [weekday]: update(current.days[weekday]) },
    }));

  const addInterval = (weekday) => {
    const day = clinicDays.get(weekday);
    const previous = form.days[weekday].at(-1);
    const start = previous?.end || (day && !day.closed ? day.open : "08:00");
    const end = day && !day.closed && day.close > start ? day.close : start;
    setDay(weekday, (intervals) => [...intervals, { key: newKey(), start, end }]);
  };

  const updateInterval = (weekday, key, patch) =>
    setDay(weekday, (intervals) =>
      intervals.map((interval) => (interval.key === key ? { ...interval, ...patch } : interval))
    );

  const removeInterval = (weekday, key) =>
    setDay(weekday, (intervals) => intervals.filter((interval) => interval.key !== key));

  const submit = async (event) => {
    event.preventDefault();
    setSubmitted(true);
    mutation.reset();
    if (Object.values(form.days).some(validateDay)) return;
    try {
      const response = await mutation.mutateAsync(toBody(form));
      if (response?.data?.schedule) setForm(toForm(response.data.schedule));
      setSubmitted(false);
      onSaved?.(response?.data?.conflicts || []);
    } catch {
      // Shown from mutation.error.
    }
  };

  return (
    <Card mt="5">
      <Heading size="4" as="h2" mb="1">
        {t("doctorSchedule.weeklyTitle")}
      </Heading>
      <Text as="p" size="2" color="gray" mb="3">
        {t("doctorSchedule.weeklyHint")}
      </Text>
      <form onSubmit={submit} noValidate>
        <fieldset className="form-reset" disabled={mutation.isPending}>
          <ul className="doctor-schedule">
            {WEEKDAY_DISPLAY_ORDER.map((weekday) => {
              const name = getWeekdayName(weekday, language);
              const intervals = form.days[weekday];
              const error = dayError(weekday);
              return (
                <li key={weekday} className="doctor-schedule__day" data-testid={`weekday-${weekday}`}>
                  <div className="doctor-schedule__label">
                    <Text weight="medium">{name}</Text>
                    <Text as="p" size="1" color="gray">
                      {clinicDayText(clinicDays.get(weekday), t)}
                    </Text>
                  </div>
                  <Flex direction="column" gap="2" className="doctor-schedule__intervals">
                    {intervals.length === 0 && (
                      <Text size="2" color="gray">
                        {t("doctorSchedule.notWorking")}
                      </Text>
                    )}
                    {intervals.map((interval, index) => (
                      <Flex key={interval.key} align="center" gap="2" wrap="wrap">
                        <TextField.Root
                          type="time"
                          dir="ltr"
                          step={60}
                          value={interval.start}
                          aria-label={t("doctorSchedule.startFor", { day: name, n: index + 1 })}
                          aria-invalid={error ? "true" : undefined}
                          onChange={(event) =>
                            updateInterval(weekday, interval.key, { start: event.target.value })
                          }
                        />
                        <Text aria-hidden="true">–</Text>
                        <TextField.Root
                          type="time"
                          dir="ltr"
                          step={60}
                          value={interval.end}
                          aria-label={t("doctorSchedule.endFor", { day: name, n: index + 1 })}
                          aria-invalid={error ? "true" : undefined}
                          onChange={(event) =>
                            updateInterval(weekday, interval.key, { end: event.target.value })
                          }
                        />
                        <Button
                          type="button"
                          size="1"
                          color="red"
                          variant="soft"
                          aria-label={t("doctorSchedule.removeIntervalFor", { day: name, n: index + 1 })}
                          onClick={() => removeInterval(weekday, interval.key)}
                        >
                          {t("doctorSchedule.removeInterval")}
                        </Button>
                      </Flex>
                    ))}
                    {error && (
                      <Text as="p" size="1" color="red" role="alert">
                        {t(error)}
                      </Text>
                    )}
                    <div>
                      <Button
                        type="button"
                        size="1"
                        variant="soft"
                        aria-label={t("doctorSchedule.addIntervalFor", { day: name })}
                        onClick={() => addInterval(weekday)}
                      >
                        {t("doctorSchedule.addInterval")}
                      </Button>
                    </div>
                  </Flex>
                </li>
              );
            })}
          </ul>

          <Flex direction="column" gap="1" mt="4" className="form-field">
            <Text size="2" weight="medium" id="doctor-slot-duration">
              {t("doctorSchedule.slotDuration")}
            </Text>
            <Select.Root
              value={form.duration}
              onValueChange={(value) => setForm((current) => ({ ...current, duration: value }))}
            >
              <Select.Trigger aria-labelledby="doctor-slot-duration" />
              <Select.Content>
                <Select.Item value={CLINIC_DEFAULT}>
                  {clinicDefault
                    ? t("doctorSchedule.clinicDefaultDuration", {
                        duration: t("clinicHours.minutes", { count: clinicDefault }),
                      })
                    : t("doctorSchedule.clinicDefault")}
                </Select.Item>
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
          {t("doctorSchedule.saved")}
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

export default DoctorWeeklyScheduleForm;
