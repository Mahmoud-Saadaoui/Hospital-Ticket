const {
  CLINIC_OPENING_HOUR,
  CLINIC_CLOSING_HOUR,
} = require("../config/clinic");

// Every helper takes the clinic timezone explicitly (D8). Callers get it from
// services/clinicConfigService.getClinicTimezone().
const formatters = new Map();

const isValidTimeZone = (timeZone) => {
  if (typeof timeZone !== "string" || !timeZone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
};

const getPartsFormatter = (timeZone) => {
  if (typeof timeZone !== "string" || !timeZone) {
    throw new TypeError("A clinic timezone is required");
  }
  let formatter = formatters.get(timeZone);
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
    formatters.set(timeZone, formatter);
  }
  return formatter;
};

const getClinicParts = (value, timeZone) => {
  const formatter = getPartsFormatter(timeZone);
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value: partValue }) => [type, Number(partValue)])
  );

  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
};

const getTimeZoneOffsetMs = (date, timeZone) => {
  const parts = getClinicParts(date, timeZone);
  if (!parts) return null;

  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );

  return asUtc - date.getTime();
};

const clinicLocalToUtc = ({ year, month, day, hour = 0, minute = 0 }, timeZone) => {
  const local = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let utcTimestamp = local;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    utcTimestamp = local - getTimeZoneOffsetMs(new Date(utcTimestamp), timeZone);
  }

  return new Date(utcTimestamp);
};

const parseClinicDateKey = (dateKey) => {
  if (typeof dateKey !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;

  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
};

const getClinicDateKey = (value, timeZone) => {
  const parts = getClinicParts(value, timeZone);
  if (!parts) return null;

  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(
    2,
    "0"
  )}-${String(parts.day).padStart(2, "0")}`;
};

const getClinicDayBounds = (value, timeZone) => {
  const parts =
    typeof value === "string"
      ? parseClinicDateKey(value)
      : getClinicParts(value, timeZone);
  if (!parts) return null;

  const start = clinicLocalToUtc(
    { year: parts.year, month: parts.month, day: parts.day },
    timeZone
  );
  const nextDay = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  const nextParts = {
    year: nextDay.getUTCFullYear(),
    month: nextDay.getUTCMonth() + 1,
    day: nextDay.getUTCDate(),
  };

  return {
    start,
    end: clinicLocalToUtc(nextParts, timeZone),
  };
};

const isValidClinicSlot = (value, timeZone) => {
  const date = value instanceof Date ? value : new Date(value);
  const parts = getClinicParts(date, timeZone);
  if (!parts) return false;

  return (
    parts.second === 0 &&
    date.getMilliseconds() === 0 &&
    parts.hour >= CLINIC_OPENING_HOUR &&
    parts.hour < CLINIC_CLOSING_HOUR &&
    (parts.minute === 0 || parts.minute === 30)
  );
};

module.exports = {
  isValidTimeZone,
  getClinicParts,
  getClinicDateKey,
  getClinicDayBounds,
  clinicLocalToUtc,
  isValidClinicSlot,
};
