// Shared helpers for the clinic schedule screens (T29).

export const SLOT_DURATIONS_MINUTES = [10, 15, 20, 30, 45, 60];
// Monday first, as weekdays are shown in the clinic; values are 0 = Sunday.
export const WEEKDAY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// 2024-01-07 was a Sunday, so day 7 + weekday is that weekday (UTC).
export const getWeekdayName = (weekday, language, style = "long") =>
  new Intl.DateTimeFormat(language, { weekday: style, timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, 7 + weekday))
  );

export const getUiLanguage = (i18n) => (i18n.resolvedLanguage || i18n.language || "fr").split("-")[0];

const pad = (value) => String(value).padStart(2, "0");

export const toDateKey = (year, monthIndex, day) => `${year}-${pad(monthIndex + 1)}-${pad(day)}`;

export const daysInMonth = (year, monthIndex) => new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

// 0 = Sunday, from a YYYY-MM-DD key (calendar date, no timezone).
export const weekdayOfDateKey = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
};

export const formatDateKey = (dateKey, language) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat(language, { dateStyle: "full", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day))
  );
};
