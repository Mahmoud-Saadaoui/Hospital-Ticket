const Doctor = require("../models/Doctor");
const DoctorAbsence = require("../models/DoctorAbsence");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const ClinicClosure = require("../models/ClinicClosure");
const Appointment = require("../models/Appointment");
const {
  DEFAULT_TIMEZONE,
  CLINIC_SLOT_DURATION_MINUTES,
  defaultWeeklyHours,
} = require("../config/clinic");
const {
  clinicLocalToUtc,
  getClinicParts,
  getClinicDayBounds,
} = require("../utils/timezone");
const { ClinicConfigError } = require("./clinicConfigService");
const { isValidDateKey } = require("./clinicScheduleService");

// T32 (PLAN §5): the one place that computes a doctor's free slots. The
// availability API and every booking path (services/bookingService.js) use it.

const MAX_RANGE_DAYS = 31;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const toMinutes = (time) => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};

const pad2 = (n) => String(n).padStart(2, "0");
const toLabel = (minutes) => `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;

const parseDateKey = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return { year, month, day };
};

const weekdayOfDateKey = (dateKey) => {
  const { year, month, day } = parseDateKey(dateKey);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
};

// Inclusive list of date keys from `from` to `to`.
const dateKeysBetween = (from, to) => {
  const keys = [];
  const { year, month, day } = parseDateKey(from);
  for (let offset = 0; ; offset += 1) {
    const date = new Date(Date.UTC(year, month - 1, day + offset));
    const key = `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
    if (key > to) break;
    keys.push(key);
  }
  return keys;
};

const overlaps = (startA, endA, startB, endB) => startA < endB && startB < endA;

// Pure slot computation (no database). Inputs:
// - dateKeys: clinic-local "YYYY-MM-DD" days, in order
// - weeklyHours: [{weekday, closed, open, close}] (clinic)
// - closedDateKeys: Set of clinic closures
// - schedule: [{weekday, start, end}] (doctor)
// - absences: [{startDate, endDate}] (doctor, inclusive)
// - durationMinutes: slot length
// - occupied: [{start: Date, durationMinutes}] slot-holding appointments
// - notBefore: Date; earlier slots are dropped (now + lead time)
// Returns [{date, slots: [{start (ISO UTC), label (clinic-local HH:mm)}]}].
const computeSlots = ({
  dateKeys,
  timeZone,
  weeklyHours,
  closedDateKeys = new Set(),
  schedule,
  absences = [],
  durationMinutes,
  occupied = [],
  notBefore,
}) => {
  const hoursByWeekday = new Map(weeklyHours.map((day) => [day.weekday, day]));
  const busy = occupied.map(({ start, durationMinutes: busyMinutes }) => {
    const startMs = new Date(start).getTime();
    return { start: startMs, end: startMs + (busyMinutes || CLINIC_SLOT_DURATION_MINUTES) * MINUTE_MS };
  });
  const durationMs = durationMinutes * MINUTE_MS;
  const notBeforeMs = notBefore ? new Date(notBefore).getTime() : -Infinity;

  return dateKeys.map((date) => {
    const slots = [];
    const weekday = weekdayOfDateKey(date);
    const clinicDay = hoursByWeekday.get(weekday);
    const open =
      clinicDay &&
      !clinicDay.closed &&
      !closedDateKeys.has(date) &&
      !absences.some((a) => a.startDate <= date && date <= a.endDate);
    if (!open) return { date, slots };

    const clinicOpen = toMinutes(clinicDay.open);
    const clinicClose = toMinutes(clinicDay.close);
    const { year, month, day } = parseDateKey(date);
    const intervals = schedule
      .filter((interval) => interval.weekday === weekday)
      .map((interval) => ({
        start: Math.max(toMinutes(interval.start), clinicOpen),
        end: Math.min(toMinutes(interval.end), clinicClose),
      }))
      .filter((interval) => interval.start < interval.end)
      .sort((a, b) => a.start - b.start);

    for (const interval of intervals) {
      for (let minutes = interval.start; minutes + durationMinutes <= interval.end; minutes += durationMinutes) {
        const hour = Math.floor(minutes / 60);
        const minute = minutes % 60;
        const start = clinicLocalToUtc({ year, month, day, hour, minute }, timeZone);
        // A local time skipped by a DST change does not exist: no slot.
        const parts = getClinicParts(start, timeZone);
        if (parts.month !== month || parts.day !== day || parts.hour !== hour || parts.minute !== minute) continue;

        const startMs = start.getTime();
        if (startMs < notBeforeMs) continue;
        const endMs = startMs + durationMs;
        if (busy.some((b) => overlaps(startMs, endMs, b.start, b.end))) continue;
        slots.push({ start: start.toISOString(), label: toLabel(minutes) });
      }
    }
    return { date, slots };
  });
};

const validationError = (errors) =>
  new ClinicConfigError(400, "VALIDATION_ERROR", "Invalid availability range", { errors });

const parseRange = ({ from, to }) => {
  const errors = [];
  if (!isValidDateKey(from)) errors.push({ field: "from", message: "Must be a date YYYY-MM-DD" });
  if (!isValidDateKey(to)) errors.push({ field: "to", message: "Must be a date YYYY-MM-DD" });
  if (!errors.length) {
    if (from > to) errors.push({ field: "to", message: "Must be on or after from" });
    else if (dateKeysBetween(from, to).length > MAX_RANGE_DAYS) {
      errors.push({ field: "to", message: `At most ${MAX_RANGE_DAYS} days` });
    }
  }
  if (errors.length) throw validationError(errors);
  return dateKeysBetween(from, to);
};

// Free slots of a doctor over clinic-local date keys (inclusive), plus the slot
// length they were sliced with. A suspended doctor or an inactive specialty
// has no slots. Pass `session` to read inside a booking transaction.
const computeDoctorAvailability = async ({ doctorId, from, to, now = new Date(), session = null }) => {
  const dateKeys = parseRange({ from, to });

  const doctor = await Doctor.findById(doctorId)
    .select("status specialtyId weeklySchedule slotDurationMinutes")
    .session(session)
    .lean();
  if (!doctor) throw new ClinicConfigError(404, "DOCTOR_NOT_FOUND", "Doctor not found");

  const empty = { durationMinutes: null, days: dateKeys.map((date) => ({ date, slots: [] })) };
  if (doctor.status !== "active") return empty;
  if (!(await Specialty.exists({ _id: doctor.specialtyId, active: true }).session(session))) {
    return empty;
  }

  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("timezone weeklyHours defaultSlotDurationMinutes minBookingLeadMinutes")
    .session(session)
    .lean();
  const timeZone = config?.timezone || DEFAULT_TIMEZONE;
  const weeklyHours = config?.weeklyHours?.length ? config.weeklyHours : defaultWeeklyHours();
  const durationMinutes =
    doctor.slotDurationMinutes ?? config?.defaultSlotDurationMinutes ?? CLINIC_SLOT_DURATION_MINUTES;
  const leadMinutes = config?.minBookingLeadMinutes ?? 0;

  const first = dateKeys[0];
  const last = dateKeys[dateKeys.length - 1];
  const rangeStart = getClinicDayBounds(first, timeZone).start;
  const rangeEnd = getClinicDayBounds(last, timeZone).end;

  // Sequential, not Promise.all: a transaction session (T33) runs one operation at a time.
  const closures = await ClinicClosure.find({ dateKey: { $gte: first, $lte: last } })
    .select("dateKey")
    .session(session)
    .lean();
  const absences = await DoctorAbsence.find({
    doctorId,
    startDate: { $lte: last },
    endDate: { $gte: first },
  })
    .select("startDate endDate")
    .session(session)
    .lean();
  // Starting up to a day earlier catches an appointment that runs into the range.
  const appointments = await Appointment.find({
    doctorId,
    occupiesSlot: true,
    appointmentDateUtc: { $gte: new Date(rangeStart.getTime() - DAY_MS), $lt: rangeEnd },
  })
    .select("appointmentDateUtc durationMinutes")
    .session(session)
    .lean();

  return {
    durationMinutes,
    days: computeSlots({
      dateKeys,
      timeZone,
      weeklyHours,
      closedDateKeys: new Set(closures.map((c) => c.dateKey)),
      schedule: doctor.weeklySchedule || [],
      absences,
      durationMinutes,
      occupied: appointments.map((a) => ({
        start: a.appointmentDateUtc,
        durationMinutes: a.durationMinutes,
      })),
      notBefore: new Date(now.getTime() + leadMinutes * MINUTE_MS),
    }),
  };
};

// GET /doctor/:id/availability?from=&to= returns {days}.
const getDoctorAvailability = async (args) => {
  const { days } = await computeDoctorAvailability(args);
  return { days };
};

module.exports = {
  MAX_RANGE_DAYS,
  computeSlots,
  computeDoctorAvailability,
  getDoctorAvailability,
};
