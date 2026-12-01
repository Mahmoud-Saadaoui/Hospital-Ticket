const {
  CLINIC_TIMEZONE,
  CLINIC_OPENING_HOUR,
  CLINIC_CLOSING_HOUR,
} = require("../config/clinic");

const partsFormatter = new Intl.DateTimeFormat("en-US", {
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

const getClinicParts = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = Object.fromEntries(
    partsFormatter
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

const getTimeZoneOffsetMs = (date) => {
  const parts = getClinicParts(date);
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

const clinicLocalToUtc = ({ year, month, day, hour = 0, minute = 0 }) => {
  let utcTimestamp = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const offset = getTimeZoneOffsetMs(new Date(utcTimestamp));
    utcTimestamp =
      Date.UTC(year, month - 1, day, hour, minute, 0, 0) - offset;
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

const getClinicDateKey = (value) => {
  const parts = getClinicParts(value);
  if (!parts) return null;

  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(
    2,
    "0"
  )}-${String(parts.day).padStart(2, "0")}`;
};

const getClinicDayBounds = (value) => {
  const parts =
    typeof value === "string"
      ? parseClinicDateKey(value)
      : getClinicParts(value);
  if (!parts) return null;

  const start = clinicLocalToUtc({
    year: parts.year,
    month: parts.month,
    day: parts.day,
  });
  const nextDay = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  const nextParts = {
    year: nextDay.getUTCFullYear(),
    month: nextDay.getUTCMonth() + 1,
    day: nextDay.getUTCDate(),
  };

  return {
    start,
    end: clinicLocalToUtc(nextParts),
  };
};

const isValidClinicSlot = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  const parts = getClinicParts(date);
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
  CLINIC_TIMEZONE,
  getClinicParts,
  getClinicDateKey,
  getClinicDayBounds,
  clinicLocalToUtc,
  isValidClinicSlot,
};
