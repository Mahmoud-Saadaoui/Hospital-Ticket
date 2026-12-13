import { useState } from "react";
import { Button, Flex, IconButton, Text } from "@radix-ui/themes";
import { ChevronLeftIcon, ChevronRightIcon } from "@radix-ui/react-icons";
import { useTranslation } from "react-i18next";
import { useAvailability } from "../../hooks/useAvailability";
import { getApiErrorMessage } from "../../utils/apiError";
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  clinicLocalToUtc,
  endOfMonthKey,
  formatDate,
  getClinicDateKey,
  mondayWeekdayIndex,
  startOfMonthKey,
} from "../../utils/date";

// A known Monday, used to name the weekday columns.
const REFERENCE_MONDAY = "2024-01-01";

/**
 * The one slot picker for patient, walk-in, and follow-up bookings.
 * A month calendar where only days with free slots can be clicked; the chosen
 * day's free times appear beside it (or below it in a narrow container).
 * `value` is the chosen slot start (ISO UTC); `onChange("")` clears it.
 * `minDate` (clinic-local "YYYY-MM-DD") is the first selectable day; default today.
 */
function SlotPicker({ doctorId, value, onChange, minDate }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const firstDay = minDate || getClinicDateKey(new Date());
  const firstMonth = startOfMonthKey(firstDay);
  const [month, setMonth] = useState(firstMonth);
  const [pickedDate, setPickedDate] = useState("");

  const from = month < firstDay ? firstDay : month;
  const to = endOfMonthKey(month);
  const query = useAvailability(doctorId, { from, to });

  if (!doctorId) {
    return <Text size="2" color="gray">{t("availability.chooseDoctorFirst")}</Text>;
  }

  const slotsByDate = new Map(
    (query.data?.data?.days || [])
      .filter((day) => day.slots.length > 0)
      .map((day) => [day.date, day.slots])
  );
  const selectedSlots = (pickedDate && slotsByDate.get(pickedDate)) || null;
  const today = getClinicDateKey(new Date());

  const format = (dateKey, options) =>
    formatDate(clinicLocalToUtc(dateKey, 12, 0), language, { dateStyle: undefined, ...options });

  const moveMonth = (offset) => {
    setMonth(addMonthsToDateKey(month, offset));
    setPickedDate("");
    onChange("");
  };

  const weekdays = Array.from({ length: 7 }, (_, index) =>
    format(addDaysToDateKey(REFERENCE_MONDAY, index), {
      weekday: language.startsWith("ar") ? "narrow" : "short",
    })
  );
  const daysInMonth = Number(to.slice(8, 10));
  const days = Array.from({ length: daysInMonth }, (_, index) => addDaysToDateKey(month, index));

  return (
    <div className="slot-picker">
      <div className="slot-picker__layout">
        <Flex direction="column" gap="3">
          <Flex justify="between" align="center" gap="2">
            <Text as="p" size="3" weight="bold" className="slot-picker__month" aria-live="polite">
              {format(month, { month: "long", year: "numeric" })}
            </Text>
            <Flex gap="1">
              <IconButton
                type="button"
                size="2"
                variant="soft"
                aria-label={t("availability.previousMonth")}
                disabled={month <= firstMonth}
                onClick={() => moveMonth(-1)}
              >
                <ChevronLeftIcon className="rtl-flip" />
              </IconButton>
              <IconButton
                type="button"
                size="2"
                variant="soft"
                aria-label={t("availability.nextMonth")}
                onClick={() => moveMonth(1)}
              >
                <ChevronRightIcon className="rtl-flip" />
              </IconButton>
            </Flex>
          </Flex>

          <div className="slot-picker__grid" aria-hidden="true">
            {weekdays.map((weekday) => (
              <span key={weekday} className="slot-picker__weekday">{weekday}</span>
            ))}
          </div>

          <div
            className="slot-picker__grid"
            role="group"
            aria-label={t("appointment.date")}
            aria-busy={query.isLoading || undefined}
          >
            {Array.from({ length: mondayWeekdayIndex(month) }, (_, index) => (
              <span key={`blank-${index}`} />
            ))}
            {days.map((dateKey) => {
              const available = slotsByDate.has(dateKey);
              const selected = available && dateKey === pickedDate;
              const classes = ["slot-picker__day"];
              if (available) classes.push("is-available");
              if (selected) classes.push("is-selected");
              if (dateKey === today) classes.push("is-today");
              return (
                <button
                  key={dateKey}
                  type="button"
                  className={classes.join(" ")}
                  disabled={!available}
                  aria-pressed={available ? selected : undefined}
                  aria-label={format(dateKey, { weekday: "long", day: "numeric", month: "long" })}
                  onClick={() => {
                    setPickedDate(dateKey);
                    onChange("");
                  }}
                >
                  {Number(dateKey.slice(8, 10))}
                </button>
              );
            })}
          </div>

          {query.isLoading && <Text size="2" color="gray">{t("availability.loading")}</Text>}
          {query.isError && (
            <Text size="2" color="red" role="alert">
              {getApiErrorMessage(query.error, t("common.error"), t)}
            </Text>
          )}
          {query.isSuccess && slotsByDate.size === 0 && (
            <Flex align="center" gap="2" wrap="wrap">
              <Text size="2" color="gray">{t("availability.noDaysInMonth")}</Text>
              <Button type="button" size="1" variant="ghost" onClick={() => moveMonth(1)}>
                {t("availability.goToNextMonth")}
              </Button>
            </Flex>
          )}
        </Flex>

        <Flex direction="column" gap="3" className="slot-picker__side">
          {selectedSlots ? (
            <>
              <Text as="p" size="2" weight="bold">
                {format(pickedDate, { weekday: "long", day: "numeric", month: "long" })}
              </Text>
              <div className="slot-picker__times" role="group" aria-label={t("appointment.time")}>
                {selectedSlots.map((slot) => (
                  <Button
                    key={slot.start}
                    type="button"
                    size="2"
                    variant={value === slot.start ? "solid" : "outline"}
                    aria-pressed={value === slot.start}
                    onClick={() => onChange(slot.start)}
                  >
                    <bdi dir="ltr">{slot.label}</bdi>
                  </Button>
                ))}
              </div>
            </>
          ) : (
            slotsByDate.size > 0 && (
              <Text size="2" color="gray" className="slot-picker__hint">
                {t("availability.pickDay")}
              </Text>
            )
          )}
        </Flex>
      </div>
    </div>
  );
}

export default SlotPicker;
