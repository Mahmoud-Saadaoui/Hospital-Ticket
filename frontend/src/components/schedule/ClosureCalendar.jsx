import { useState } from "react";
import { Button, Card, Flex, Heading, IconButton, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import {
  useClinicClosures,
  useCreateClinicClosure,
  useDeleteClinicClosure,
} from "../../hooks/useClinic";
import { getClinicDateKey } from "../../utils/date";
import { getApiErrorMessage } from "../../utils/apiError";
import {
  WEEKDAY_DISPLAY_ORDER,
  daysInMonth,
  formatDateKey,
  getUiLanguage,
  getWeekdayName,
  toDateKey,
  weekdayOfDateKey,
} from "./scheduleUtils";

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LABEL_LENGTH = 120;

// Month view of the closures (clinic-local dates), with add and remove.
const ClosureCalendar = ({ onChanged }) => {
  const { t, i18n } = useTranslation();
  const language = getUiLanguage(i18n);
  const todayKey = getClinicDateKey(new Date());
  const [month, setMonth] = useState(() => {
    const [year, monthNumber] = todayKey.split("-").map(Number);
    return { year, index: monthNumber - 1 };
  });
  const [dateKey, setDateKey] = useState(todayKey);
  const [label, setLabel] = useState("");
  const [localError, setLocalError] = useState("");

  const lastDay = daysInMonth(month.year, month.index);
  const from = toDateKey(month.year, month.index, 1);
  const to = toDateKey(month.year, month.index, lastDay);
  const closuresQuery = useClinicClosures({ from, to });
  const closures = closuresQuery.data?.data?.closures || [];
  const closureByDate = new Map(closures.map((closure) => [closure.dateKey, closure]));

  const createMutation = useCreateClinicClosure();
  const deleteMutation = useDeleteClinicClosure();

  const moveMonth = (delta) =>
    setMonth(({ year, index }) => {
      const next = new Date(Date.UTC(year, index + delta, 1));
      return { year: next.getUTCFullYear(), index: next.getUTCMonth() };
    });

  const add = async (event) => {
    event.preventDefault();
    createMutation.reset();
    deleteMutation.reset();
    setLocalError("");
    if (!DATE_KEY_PATTERN.test(dateKey)) {
      setLocalError(t("clinicHours.invalidDate"));
      return;
    }
    try {
      const response = await createMutation.mutateAsync({ dateKey, label: label.trim() });
      setLabel("");
      onChanged?.(response?.data?.conflicts || []);
    } catch {
      // Shown from createMutation.error.
    }
  };

  const remove = async (closure) => {
    createMutation.reset();
    deleteMutation.reset();
    setLocalError("");
    try {
      const response = await deleteMutation.mutateAsync(closure.id);
      onChanged?.(response?.data?.conflicts || []);
    } catch {
      // Shown from deleteMutation.error.
    }
  };

  const monthTitle = new Intl.DateTimeFormat(language, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(month.year, month.index, 1)));

  // Blank cells before day 1, Monday first.
  const leading = WEEKDAY_DISPLAY_ORDER.indexOf(weekdayOfDateKey(from));
  const cells = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: lastDay }, (_, i) => toDateKey(month.year, month.index, i + 1)),
  ];

  const mutationError = createMutation.error || deleteMutation.error;
  const error =
    localError ||
    (mutationError && getApiErrorMessage(mutationError, t("common.error"), t)) ||
    (closuresQuery.isError && getApiErrorMessage(closuresQuery.error, t("common.error"), t));

  return (
    <Card mt="5">
      <Heading size="4" as="h2" mb="3">
        {t("clinicHours.closuresTitle")}
      </Heading>
      <Text as="p" size="2" color="gray" mb="3">
        {t("clinicHours.closuresHint")}
      </Text>

      <Flex align="center" justify="between" gap="2" mb="2">
        <IconButton
          type="button"
          variant="soft"
          aria-label={t("clinicHours.previousMonth")}
          onClick={() => moveMonth(-1)}
        >
          <span className="rtl-flip" aria-hidden="true">‹</span>
        </IconButton>
        <Text weight="bold" aria-live="polite">
          {monthTitle}
        </Text>
        <IconButton
          type="button"
          variant="soft"
          aria-label={t("clinicHours.nextMonth")}
          onClick={() => moveMonth(1)}
        >
          <span className="rtl-flip" aria-hidden="true">›</span>
        </IconButton>
      </Flex>

      <div className="closure-calendar" role="grid" aria-label={monthTitle}>
        {WEEKDAY_DISPLAY_ORDER.map((weekday) => (
          <div key={`h${weekday}`} className="closure-calendar__head" role="columnheader">
            {getWeekdayName(weekday, language, "short")}
          </div>
        ))}
        {cells.map((cellKey, index) =>
          cellKey ? (
            <button
              key={cellKey}
              type="button"
              role="gridcell"
              className={[
                "closure-calendar__day",
                closureByDate.has(cellKey) && "is-closure",
                cellKey === dateKey && "is-selected",
                cellKey === todayKey && "is-today",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-selected={cellKey === dateKey}
              aria-label={
                closureByDate.has(cellKey)
                  ? t("clinicHours.closedOn", { date: formatDateKey(cellKey, language) })
                  : formatDateKey(cellKey, language)
              }
              onClick={() => setDateKey(cellKey)}
            >
              {Number(cellKey.slice(8))}
            </button>
          ) : (
            <div key={`blank${index}`} className="closure-calendar__blank" />
          )
        )}
      </div>

      <form onSubmit={add} noValidate>
        <fieldset className="form-reset responsive-form" disabled={createMutation.isPending}>
          <Text as="label" className="form-field" size="2" weight="medium">
            {t("clinicHours.closureDate")}
            <TextField.Root
              type="date"
              dir="ltr"
              value={dateKey}
              onChange={(event) => setDateKey(event.target.value)}
            />
          </Text>
          <Text as="label" className="form-field" size="2" weight="medium">
            {t("clinicHours.closureLabel")}
            <TextField.Root
              value={label}
              maxLength={MAX_LABEL_LENGTH}
              placeholder={t("clinicHours.closureLabelPlaceholder")}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Text>
          <Flex className="form-field--full">
            <Button type="submit" loading={createMutation.isPending}>
              {t("clinicHours.addClosure")}
            </Button>
          </Flex>
        </fieldset>
      </form>

      {error && (
        <Text as="p" color="red" role="alert" mt="3">
          {error}
        </Text>
      )}

      <Heading size="3" as="h3" mt="4" mb="2">
        {t("clinicHours.closuresInMonth")}
      </Heading>
      {closures.length === 0 ? (
        <Text color="gray">{t("clinicHours.noClosures")}</Text>
      ) : (
        <ul className="closure-list">
          {closures.map((closure) => (
            <li key={closure.id} className="closure-list__item">
              <Text>
                {formatDateKey(closure.dateKey, language)}
                {closure.label && <Text color="gray"> · {closure.label}</Text>}
              </Text>
              <Button
                type="button"
                color="red"
                variant="soft"
                size="1"
                disabled={deleteMutation.isPending}
                aria-label={t("clinicHours.removeClosure", { date: formatDateKey(closure.dateKey, language) })}
                onClick={() => remove(closure)}
              >
                {t("common.delete")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

export default ClosureCalendar;
