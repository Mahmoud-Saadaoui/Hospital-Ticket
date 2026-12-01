import { CLINIC_TIMEZONE } from "../config/clinic.js";

const clinicDateTimeOptions = {
  timeZone: CLINIC_TIMEZONE,
};

export const toDate = (value) => {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDate = (value, locale = "en", options = {}) => {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    ...options,
    ...clinicDateTimeOptions,
  }).format(date);
};

export const formatDateTime = (value, locale = "en") => {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    ...clinicDateTimeOptions,
  }).format(date);
};

export const formatTime = (value, locale = "en") => {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    ...clinicDateTimeOptions,
  }).format(date);
};

export const isPast = (value, referenceDate = new Date()) => {
  const date = toDate(value);
  return date ? date.getTime() <= referenceDate.getTime() : true;
};

const clinicPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: CLINIC_TIMEZONE,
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

export const getClinicParts = (value) => {
  const date = toDate(value);
  if (!date) return null;

  const parts = Object.fromEntries(
    clinicPartsFormatter
      .formatToParts(date)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, Number(value)])
  );

  return parts;
};

const getTimeZoneOffsetMs = (date) => {
  const parts = getClinicParts(date);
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

export const clinicLocalToUtc = (dateKey, hour = 0, minute = 0) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const localTimestamp = Date.UTC(year, month - 1, day, hour, minute);
  let utcTimestamp = localTimestamp;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    utcTimestamp =
      localTimestamp - getTimeZoneOffsetMs(new Date(utcTimestamp));
  }

  return new Date(utcTimestamp);
};

export const getClinicDateKey = (value) => {
  const parts = getClinicParts(value);
  if (!parts) return null;

  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(
    2,
    "0"
  )}-${String(parts.day).padStart(2, "0")}`;
};
