import { useState } from "react";
import { Button, Flex, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useAvailability } from "../../hooks/useAvailability";
import { getApiErrorMessage } from "../../utils/apiError";
import {
  addDaysToDateKey,
  clinicLocalToUtc,
  formatDate,
  getClinicDateKey,
} from "../../utils/date";

// Days fetched at once (the API allows up to 31).
export const WINDOW_DAYS = 14;

/**
 * T34: the one slot picker for patient, walk-in, and follow-up bookings.
 * Shows only the days that still have free slots, then only those slots.
 * `value` is the chosen slot start (ISO UTC); `onChange("")` clears it.
 * `minDate` (clinic-local "YYYY-MM-DD") is the first selectable day; default today.
 */
function SlotPicker({ doctorId, value, onChange, minDate }) {
  const { t, i18n } = useTranslation();
  const firstDay = minDate || getClinicDateKey(new Date());
  const [windowStart, setWindowStart] = useState(firstDay);
  const [pickedDate, setPickedDate] = useState("");

  const from = windowStart < firstDay ? firstDay : windowStart;
  const to = addDaysToDateKey(from, WINDOW_DAYS - 1);
  const query = useAvailability(doctorId, { from, to });

  if (!doctorId) {
    return <Text size="2" color="gray">{t("availability.chooseDoctorFirst")}</Text>;
  }

  const days = (query.data?.data?.days || []).filter((day) => day.slots.length > 0);
  const selectedDay = days.find((day) => day.date === pickedDate) || days[0] || null;

  const moveWindow = (offset) => {
    setWindowStart(addDaysToDateKey(from, offset));
    setPickedDate("");
    onChange("");
  };

  const dayLabel = (dateKey) =>
    formatDate(clinicLocalToUtc(dateKey, 12, 0), i18n.language, {
      dateStyle: undefined,
      weekday: "short",
      day: "numeric",
      month: "short",
    });

  return (
    <Flex direction="column" gap="3">
      <Flex justify="between" align="center" gap="2" wrap="wrap">
        <Button
          type="button"
          size="1"
          variant="ghost"
          disabled={from <= firstDay}
          onClick={() => moveWindow(-WINDOW_DAYS)}
        >
          {t("availability.previous")}
        </Button>
        <Text size="2" color="gray">
          {t("availability.range", { from: dayLabel(from), to: dayLabel(to) })}
        </Text>
        <Button type="button" size="1" variant="ghost" onClick={() => moveWindow(WINDOW_DAYS)}>
          {t("availability.next")}
        </Button>
      </Flex>

      {query.isLoading && <Text size="2" color="gray">{t("availability.loading")}</Text>}
      {query.isError && (
        <Text size="2" color="red" role="alert">
          {getApiErrorMessage(query.error, t("common.error"), t)}
        </Text>
      )}
      {query.isSuccess && days.length === 0 && (
        <Text size="2" color="gray">{t("availability.noDays")}</Text>
      )}

      {days.length > 0 && (
        <>
          <Flex direction="column" gap="2" role="group" aria-label={t("appointment.date")}>
            <Text size="2" weight="medium">{t("appointment.date")}</Text>
            <Flex gap="2" wrap="wrap">
              {days.map((day) => {
                const active = selectedDay?.date === day.date;
                return (
                  <Button
                    key={day.date}
                    type="button"
                    size="1"
                    variant={active ? "solid" : "soft"}
                    aria-pressed={active}
                    onClick={() => {
                      setPickedDate(day.date);
                      onChange("");
                    }}
                  >
                    {dayLabel(day.date)}
                  </Button>
                );
              })}
            </Flex>
          </Flex>

          <Flex direction="column" gap="2" role="group" aria-label={t("appointment.time")}>
            <Text size="2" weight="medium">{t("appointment.time")}</Text>
            <Flex gap="2" wrap="wrap">
              {selectedDay.slots.map((slot) => (
                <Button
                  key={slot.start}
                  type="button"
                  size="1"
                  variant={value === slot.start ? "solid" : "soft"}
                  aria-pressed={value === slot.start}
                  onClick={() => onChange(slot.start)}
                >
                  <bdi dir="ltr">{slot.label}</bdi>
                </Button>
              ))}
            </Flex>
          </Flex>
        </>
      )}
    </Flex>
  );
}

export default SlotPicker;
