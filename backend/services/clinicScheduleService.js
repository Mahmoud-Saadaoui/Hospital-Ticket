const mongoose = require("mongoose");
const ClinicConfig = require("../models/ClinicConfig");
const ClinicClosure = require("../models/ClinicClosure");
const Appointment = require("../models/Appointment");
const {
  DEFAULT_TIMEZONE,
  CLINIC_SLOT_DURATION_MINUTES,
  SLOT_DURATIONS_MINUTES,
  defaultWeeklyHours,
} = require("../config/clinic");
const { getClinicParts, getClinicDateKey } = require("../utils/timezone");
const { recordAdminAction } = require("./auditService");
const { ClinicConfigError, invalidateClinicConfigCache } = require("./clinicConfigService");

// T28: clinic weekly hours (PUT /clinic/hours) and closures (/clinic/closures).
// Changes never move or cancel appointments (PLAN §5): every mutation returns
// the booked appointments that now fall outside the rules, as `conflicts`.

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const MAX_LABEL_LENGTH = 120;

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const toMinutes = (time) => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};

// A real calendar date: "2026-02-30" is refused.
const isValidDateKey = (value) => {
  if (typeof value !== "string") return false;
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const weekdayOfDateKey = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
};

const validationError = (errors) =>
  new ClinicConfigError(400, "VALIDATION_ERROR", "Invalid clinic schedule", { errors });

// Body: { weeklyHours: [7 × ({weekday, open, close} | {weekday, closed: true})],
//         defaultSlotDurationMinutes? }
const parseHoursBody = (body) => {
  const errors = [];
  if (!isPlainObject(body)) {
    return { errors: [{ field: "body", message: "Must be an object" }] };
  }
  for (const key of Object.keys(body)) {
    if (!["weeklyHours", "defaultSlotDurationMinutes"].includes(key)) {
      errors.push({ field: key, message: "Unknown field" });
    }
  }

  const { weeklyHours, defaultSlotDurationMinutes } = body;
  if (
    defaultSlotDurationMinutes !== undefined &&
    !SLOT_DURATIONS_MINUTES.includes(defaultSlotDurationMinutes)
  ) {
    errors.push({
      field: "defaultSlotDurationMinutes",
      message: `Must be one of ${SLOT_DURATIONS_MINUTES.join(", ")}`,
    });
  }

  const days = [];
  if (!Array.isArray(weeklyHours) || weeklyHours.length !== WEEKDAYS.length) {
    errors.push({ field: "weeklyHours", message: "Must list the 7 weekdays" });
  } else {
    const seen = new Set();
    weeklyHours.forEach((entry, index) => {
      const field = `weeklyHours.${index}`;
      if (!isPlainObject(entry) || !WEEKDAYS.includes(entry.weekday)) {
        errors.push({ field, message: "weekday must be an integer from 0 to 6" });
        return;
      }
      if (seen.has(entry.weekday)) {
        errors.push({ field, message: "Each weekday must appear once" });
        return;
      }
      seen.add(entry.weekday);
      const unknown = Object.keys(entry).filter((k) => !["weekday", "closed", "open", "close"].includes(k));
      if (unknown.length) {
        errors.push({ field, message: `Unknown field: ${unknown.join(", ")}` });
        return;
      }
      if (entry.closed !== undefined && typeof entry.closed !== "boolean") {
        errors.push({ field, message: "closed must be true or false" });
        return;
      }
      if (entry.closed) {
        days.push({ weekday: entry.weekday, closed: true, open: null, close: null });
        return;
      }
      if (!TIME_PATTERN.test(entry.open ?? "") || !TIME_PATTERN.test(entry.close ?? "")) {
        errors.push({ field, message: "open and close must be HH:mm" });
        return;
      }
      if (toMinutes(entry.open) >= toMinutes(entry.close)) {
        errors.push({ field, message: "open must be before close" });
        return;
      }
      days.push({ weekday: entry.weekday, closed: false, open: entry.open, close: entry.close });
    });
  }

  days.sort((a, b) => a.weekday - b.weekday);
  return { weeklyHours: days, defaultSlotDurationMinutes, errors };
};

const parseClosureBody = (body) => {
  if (!isPlainObject(body)) return { errors: [{ field: "body", message: "Must be an object" }] };
  const errors = [];
  for (const key of Object.keys(body)) {
    if (!["dateKey", "label"].includes(key)) errors.push({ field: key, message: "Unknown field" });
  }
  if (!isValidDateKey(body.dateKey)) {
    errors.push({ field: "dateKey", message: "Must be a date YYYY-MM-DD" });
  }
  let label = "";
  if (body.label !== undefined && body.label !== null) {
    if (typeof body.label !== "string") errors.push({ field: "label", message: "Must be a string" });
    else if (body.label.trim().length > MAX_LABEL_LENGTH) {
      errors.push({ field: "label", message: `At most ${MAX_LABEL_LENGTH} characters` });
    } else label = body.label.trim();
  }
  return { dateKey: body.dateKey, label, errors };
};

const toHours = (config) => ({
  weeklyHours: (config?.weeklyHours?.length ? config.weeklyHours : defaultWeeklyHours()).map(
    ({ weekday, closed, open, close }) => ({
      weekday,
      closed: Boolean(closed),
      open: closed ? null : open,
      close: closed ? null : close,
    })
  ),
  defaultSlotDurationMinutes: config?.defaultSlotDurationMinutes ?? CLINIC_SLOT_DURATION_MINUTES,
});

const toClosure = (closure) => ({
  id: String(closure._id),
  dateKey: closure.dateKey,
  label: closure.label || "",
});

// Upcoming slot-holding appointments that the current hours or closures no
// longer allow. IDs and times only: no patient data (D13).
const findScheduleConflicts = async ({ now = new Date() } = {}) => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("timezone weeklyHours defaultSlotDurationMinutes")
    .lean();
  const timeZone = config?.timezone || DEFAULT_TIMEZONE;
  const { weeklyHours } = toHours(config);
  const hoursByWeekday = new Map(weeklyHours.map((day) => [day.weekday, day]));

  const appointments = await Appointment.find({
    occupiesSlot: true,
    appointmentDateUtc: { $gte: now },
  })
    .select("doctorId specialtyId appointmentDateUtc clinicLocalDateKey status durationMinutes")
    .sort({ appointmentDateUtc: 1, _id: 1 })
    .lean();
  if (!appointments.length) return [];

  const dateKeys = [...new Set(appointments.map((a) => getClinicDateKey(a.appointmentDateUtc, timeZone)))];
  const closed = new Set(
    (await ClinicClosure.find({ dateKey: { $in: dateKeys } }).select("dateKey").lean()).map(
      (closure) => closure.dateKey
    )
  );

  const conflicts = [];
  for (const appointment of appointments) {
    const dateKey = getClinicDateKey(appointment.appointmentDateUtc, timeZone);
    const parts = getClinicParts(appointment.appointmentDateUtc, timeZone);
    const day = hoursByWeekday.get(weekdayOfDateKey(dateKey));
    // Appointments booked before T33 have no stored duration: they were 30 min.
    const duration = appointment.durationMinutes || CLINIC_SLOT_DURATION_MINUTES;
    const start = parts.hour * 60 + parts.minute;

    let reason = null;
    if (closed.has(dateKey)) reason = "closure";
    else if (!day || day.closed) reason = "closed_day";
    else if (start < toMinutes(day.open) || start + duration > toMinutes(day.close)) {
      reason = "outside_hours";
    }
    if (reason) {
      conflicts.push({
        appointmentId: String(appointment._id),
        doctorId: String(appointment.doctorId),
        specialtyId: appointment.specialtyId ? String(appointment.specialtyId) : null,
        appointmentDateUtc: appointment.appointmentDateUtc,
        clinicLocalDateKey: dateKey,
        status: appointment.status,
        reason,
      });
    }
  }
  return conflicts;
};

const runInTransaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    invalidateClinicConfigCache();
    await session.endSession();
  }
};

const getClinicHours = async () =>
  toHours(await ClinicConfig.findOne({ singletonKey: "default" }).lean());

const updateClinicHours = async ({ body, actorId = null }) => {
  const { weeklyHours, defaultSlotDurationMinutes, errors } = parseHoursBody(body);
  if (errors.length) throw validationError(errors);

  const hours = await runInTransaction(async (session) => {
    let config = await ClinicConfig.findOne({ singletonKey: "default" }).session(session);
    if (!config) {
      [config] = await ClinicConfig.create([{ singletonKey: "default" }], { session });
    }
    const before = toHours(config);
    const changed = [];
    if (JSON.stringify(before.weeklyHours) !== JSON.stringify(weeklyHours)) {
      config.weeklyHours = weeklyHours;
      changed.push("weeklyHours");
    }
    if (
      defaultSlotDurationMinutes !== undefined &&
      before.defaultSlotDurationMinutes !== defaultSlotDurationMinutes
    ) {
      config.defaultSlotDurationMinutes = defaultSlotDurationMinutes;
      changed.push("defaultSlotDurationMinutes");
    }
    if (changed.length) {
      await config.save({ session });
      await recordAdminAction({
        actorUserId: actorId,
        action: "clinic.hours_update",
        targetType: "ClinicConfig",
        targetId: config._id,
        meta: { fields: changed },
      }, { session });
    }
    return toHours(config);
  });

  return { hours, conflicts: await findScheduleConflicts() };
};

// Optional ?from=&to= (clinic-local date keys, inclusive).
const listClosures = async ({ from, to } = {}) => {
  const errors = [];
  if (from !== undefined && from !== "" && !isValidDateKey(from)) {
    errors.push({ field: "from", message: "Must be a date YYYY-MM-DD" });
  }
  if (to !== undefined && to !== "" && !isValidDateKey(to)) {
    errors.push({ field: "to", message: "Must be a date YYYY-MM-DD" });
  }
  if (errors.length) throw validationError(errors);

  const filter = {};
  if (from) filter.dateKey = { ...filter.dateKey, $gte: from };
  if (to) filter.dateKey = { ...filter.dateKey, $lte: to };
  const closures = await ClinicClosure.find(filter).sort({ dateKey: 1 }).lean();
  return closures.map(toClosure);
};

const closureExists = () =>
  new ClinicConfigError(409, "CLOSURE_EXISTS", "This date is already a closure");

const createClosure = async ({ body, actorId = null }) => {
  const { dateKey, label, errors } = parseClosureBody(body);
  if (errors.length) throw validationError(errors);

  let closure;
  try {
    closure = await runInTransaction(async (session) => {
      if (await ClinicClosure.exists({ dateKey }).session(session)) throw closureExists();
      const [created] = await ClinicClosure.create(
        [{ dateKey, label, createdBy: actorId }],
        { session }
      );
      await recordAdminAction({
        actorUserId: actorId,
        action: "clinic.closure_create",
        targetType: "ClinicClosure",
        targetId: created._id,
        meta: { dateKey },
      }, { session });
      return created;
    });
  } catch (error) {
    if (error?.code === 11000) throw closureExists();
    throw error;
  }

  return { closure: toClosure(closure), conflicts: await findScheduleConflicts() };
};

const deleteClosure = async ({ id, actorId = null }) => {
  const notFound = new ClinicConfigError(404, "CLOSURE_NOT_FOUND", "Closure not found");
  if (!mongoose.Types.ObjectId.isValid(id)) throw notFound;

  await runInTransaction(async (session) => {
    const closure = await ClinicClosure.findOneAndDelete({ _id: id }, { session });
    if (!closure) throw notFound;
    await recordAdminAction({
      actorUserId: actorId,
      action: "clinic.closure_delete",
      targetType: "ClinicClosure",
      targetId: closure._id,
      meta: { dateKey: closure.dateKey },
    }, { session });
  });

  return { conflicts: await findScheduleConflicts() };
};

module.exports = {
  parseHoursBody,
  isValidDateKey,
  findScheduleConflicts,
  getClinicHours,
  updateClinicHours,
  listClosures,
  createClosure,
  deleteClosure,
};
