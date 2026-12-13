import { DEFAULT_CLINIC_TIMEZONE } from "../config/clinic.js";

// Every date is shown in the clinic timezone, never the browser's (D8).
// ClinicGate (hooks/useClinic.js) sets it from GET /clinic/public before the
// app renders; each helper also accepts an explicit `timeZone` argument.
let clinicTimeZone = DEFAULT_CLINIC_TIMEZONE;

export const isValidTimeZone = (timeZone) => {
  if (typeof timeZone !== "string" || !timeZone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
};

export const setClinicTimeZone = (timeZone) => {
  clinicTimeZone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_CLINIC_TIMEZONE;
  return clinicTimeZone;
};

export const getClinicTimeZone = () => clinicTimeZone;

export const toDate = (value) => {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDate = (value, locale = "en", options = {}, timeZone = clinicTimeZone) => {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    ...options,
    timeZone,
  }).format(date);
};

export const formatDateTime = (value, locale = "en", timeZone = clinicTimeZone) => {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(date);
};

export const formatTime = (value, locale = "en", timeZone = clinicTimeZone) => {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
};

export const isPast = (value, referenceDate = new Date()) => {
  const date = toDate(value);
  return date ? date.getTime() <= referenceDate.getTime() : true;
};

const partsFormatters = new Map();

const getPartsFormatter = (timeZone) => {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      calendar: "gregory",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partsFormatters.set(timeZone, formatter);
  }
  return formatter;
};

export const getClinicParts = (value, timeZone = clinicTimeZone) => {
  const date = toDate(value);
  if (!date) return null;

  return Object.fromEntries(
    getPartsFormatter(timeZone)
      .formatToParts(date)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, Number(value)])
  );
};

const getTimeZoneOffsetMs = (date, timeZone) => {
  const parts = getClinicParts(date, timeZone);
  if (!parts) return null;

  return (
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second
    ) - date.getTime()
  );
};

export const clinicLocalToUtc = (dateKey, hour = 0, minute = 0, timeZone = clinicTimeZone) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const localTimestamp = Date.UTC(year, month - 1, day, hour, minute);
  let utcTimestamp = localTimestamp;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    utcTimestamp =
      localTimestamp - getTimeZoneOffsetMs(new Date(utcTimestamp), timeZone);
  }

  return new Date(utcTimestamp);
};

export const getClinicDateKey = (value, timeZone = clinicTimeZone) => {
  const parts = getClinicParts(value, timeZone);
  if (!parts) return null;

  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(
    2,
    "0"
  )}-${String(parts.day).padStart(2, "0")}`;
};

// Adds whole days to a clinic-local "YYYY-MM-DD" key (calendar arithmetic, no timezone).
export const addDaysToDateKey = (dateKey, days) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey || "");
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return date.toISOString().slice(0, 10);
};

// Month helpers on clinic-local "YYYY-MM-DD" keys (calendar arithmetic, no timezone).
const parseDateKey = (dateKey) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey || "");
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
};

const toDateKey = (date) => date.toISOString().slice(0, 10);

export const startOfMonthKey = (dateKey) => {
  const parts = parseDateKey(dateKey);
  return parts ? toDateKey(new Date(Date.UTC(parts.year, parts.month - 1, 1))) : null;
};

export const endOfMonthKey = (dateKey) => {
  const parts = parseDateKey(dateKey);
  return parts ? toDateKey(new Date(Date.UTC(parts.year, parts.month, 0))) : null;
};

// Returns the first day of the month `months` away from dateKey's month.
export const addMonthsToDateKey = (dateKey, months) => {
  const parts = parseDateKey(dateKey);
  return parts ? toDateKey(new Date(Date.UTC(parts.year, parts.month - 1 + months, 1))) : null;
};

// 0 = Monday … 6 = Sunday (the clinic's weeks start on Monday).
export const mondayWeekdayIndex = (dateKey) => {
  const parts = parseDateKey(dateKey);
  if (!parts) return null;
  return (new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay() + 6) % 7;
};
