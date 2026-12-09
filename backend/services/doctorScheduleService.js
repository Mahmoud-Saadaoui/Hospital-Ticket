const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const DoctorAbsence = require("../models/DoctorAbsence");
const Appointment = require("../models/Appointment");
const {
  CLINIC_SLOT_DURATION_MINUTES,
  SLOT_DURATIONS_MINUTES,
} = require("../config/clinic");
const { getClinicParts, getClinicDateKey } = require("../utils/timezone");
const { recordAdminAction } = require("./auditService");
const { ClinicConfigError, getClinicTimezone } = require("./clinicConfigService");
const { isValidDateKey, getClinicHours } = require("./clinicScheduleService");

// T30 (D7): a doctor's weekly schedule (PUT /doctor/:id/schedule) and absences
// (/doctor/:id/absences). Like the clinic rules (T28), changes never move or
// cancel appointments: every mutation returns, as `conflicts`, this doctor's
// upcoming booked appointments that the new rules no longer allow.

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const MAX_REASON_LENGTH = 120;

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const toMinutes = (time) => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};

const weekdayOfDateKey = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
};

const scheduleError = (status, code, message, details) =>
  new ClinicConfigError(status, code, message, details);

const validationError = (errors) =>
  scheduleError(400, "VALIDATION_ERROR", "Invalid doctor schedule", { errors });

const doctorNotFound = () => scheduleError(404, "DOCTOR_NOT_FOUND", "Doctor not found");

// Body: { weeklySchedule: [{weekday, start, end}], slotDurationMinutes?: number|null }
const parseScheduleBody = (body) => {
  if (!isPlainObject(body)) return { errors: [{ field: "body", message: "Must be an object" }] };
  const errors = [];
  for (const key of Object.keys(body)) {
    if (!["weeklySchedule", "slotDurationMinutes"].includes(key)) {
      errors.push({ field: key, message: "Unknown field" });
    }
  }

  const { weeklySchedule, slotDurationMinutes } = body;
  if (
    slotDurationMinutes !== undefined &&
    slotDurationMinutes !== null &&
    !SLOT_DURATIONS_MINUTES.includes(slotDurationMinutes)
  ) {
    errors.push({
      field: "slotDurationMinutes",
      message: `Must be null or one of ${SLOT_DURATIONS_MINUTES.join(", ")}`,
    });
  }

  const intervals = [];
  if (!Array.isArray(weeklySchedule)) {
    errors.push({ field: "weeklySchedule", message: "Must be an array" });
  } else {
    weeklySchedule.forEach((entry, index) => {
      const field = `weeklySchedule.${index}`;
      if (!isPlainObject(entry) || !WEEKDAYS.includes(entry.weekday)) {
        errors.push({ field, message: "weekday must be an integer from 0 to 6" });
        return;
      }
      const unknown = Object.keys(entry).filter((k) => !["weekday", "start", "end"].includes(k));
      if (unknown.length) {
        errors.push({ field, message: `Unknown field: ${unknown.join(", ")}` });
        return;
      }
      if (!TIME_PATTERN.test(entry.start ?? "") || !TIME_PATTERN.test(entry.end ?? "")) {
        errors.push({ field, message: "start and end must be HH:mm" });
        return;
      }
      if (toMinutes(entry.start) >= toMinutes(entry.end)) {
        errors.push({ field, message: "start must be before end" });
        return;
      }
      intervals.push({ weekday: entry.weekday, start: entry.start, end: entry.end });
    });
  }

  intervals.sort((a, b) => a.weekday - b.weekday || toMinutes(a.start) - toMinutes(b.start));
  return { weeklySchedule: intervals, slotDurationMinutes, errors };
};

// Business rules, checked after the format: inside the clinic hours of that
// weekday, and no overlap between intervals of the same weekday (touching is fine).
const checkScheduleRules = (intervals, clinicHours) => {
  const hoursByWeekday = new Map(clinicHours.weeklyHours.map((day) => [day.weekday, day]));
  const outside = intervals.filter((interval) => {
    const day = hoursByWeekday.get(interval.weekday);
    return (
      !day ||
      day.closed ||
      toMinutes(interval.start) < toMinutes(day.open) ||
      toMinutes(interval.end) > toMinutes(day.close)
    );
  });
  if (outside.length) {
    throw scheduleError(400, "SCHEDULE_OUTSIDE_CLINIC_HOURS", "Interval outside clinic hours", {
      intervals: outside,
    });
  }
  for (let i = 1; i < intervals.length; i += 1) {
    const previous = intervals[i - 1];
    const current = intervals[i];
    if (
      previous.weekday === current.weekday &&
      toMinutes(current.start) < toMinutes(previous.end)
    ) {
      throw scheduleError(400, "SCHEDULE_OVERLAP", "Intervals overlap", {
        intervals: [previous, current],
      });
    }
  }
};

const parseAbsenceBody = (body) => {
  if (!isPlainObject(body)) return { errors: [{ field: "body", message: "Must be an object" }] };
  const errors = [];
  for (const key of Object.keys(body)) {
    if (!["startDate", "endDate", "reason"].includes(key)) {
      errors.push({ field: key, message: "Unknown field" });
    }
  }
  if (!isValidDateKey(body.startDate)) {
    errors.push({ field: "startDate", message: "Must be a date YYYY-MM-DD" });
  }
  if (!isValidDateKey(body.endDate)) {
    errors.push({ field: "endDate", message: "Must be a date YYYY-MM-DD" });
  }
  if (isValidDateKey(body.startDate) && isValidDateKey(body.endDate) && body.startDate > body.endDate) {
    errors.push({ field: "endDate", message: "Must be on or after startDate" });
  }
  let reason = "";
  if (body.reason !== undefined && body.reason !== null) {
    if (typeof body.reason !== "string") errors.push({ field: "reason", message: "Must be a string" });
    else if (body.reason.trim().length > MAX_REASON_LENGTH) {
      errors.push({ field: "reason", message: `At most ${MAX_REASON_LENGTH} characters` });
    } else reason = body.reason.trim();
  }
  return { startDate: body.startDate, endDate: body.endDate, reason, errors };
};

const toSchedule = (doctor) => ({
  weeklySchedule: (doctor.weeklySchedule || []).map(({ weekday, start, end }) => ({
    weekday,
    start,
    end,
  })),
  slotDurationMinutes: doctor.slotDurationMinutes ?? null,
});

const toAbsence = (absence) => ({
  id: String(absence._id),
  doctorId: String(absence.doctorId),
  startDate: absence.startDate,
  endDate: absence.endDate,
  reason: absence.reason || "",
});

// This doctor's upcoming slot-holding appointments that fall on an absence or
// outside the weekly schedule. IDs and times only: no patient data (D13).
const findDoctorConflicts = async (doctorId, { now = new Date() } = {}) => {
  const doctor = await Doctor.findById(doctorId).select("weeklySchedule").lean();
  if (!doctor) return [];
  const appointments = await Appointment.find({
    doctorId,
    occupiesSlot: true,
    appointmentDateUtc: { $gte: now },
  })
    .select("doctorId specialtyId appointmentDateUtc status durationMinutes")
    .sort({ appointmentDateUtc: 1, _id: 1 })
    .lean();
  if (!appointments.length) return [];

  const timeZone = await getClinicTimezone();
  const dateKeys = appointments.map((a) => getClinicDateKey(a.appointmentDateUtc, timeZone));
  const absences = await DoctorAbsence.find({
    doctorId,
    startDate: { $lte: dateKeys[dateKeys.length - 1] },
    endDate: { $gte: dateKeys[0] },
  })
    .select("startDate endDate")
    .lean();
  const schedule = doctor.weeklySchedule || [];

  const conflicts = [];
  appointments.forEach((appointment, index) => {
    const dateKey = dateKeys[index];
    const parts = getClinicParts(appointment.appointmentDateUtc, timeZone);
    // Appointments booked before T33 have no stored duration: they were 30 min.
    const duration = appointment.durationMinutes || CLINIC_SLOT_DURATION_MINUTES;
    const start = parts.hour * 60 + parts.minute;
    const weekday = weekdayOfDateKey(dateKey);

    let reason = null;
    if (absences.some((a) => a.startDate <= dateKey && dateKey <= a.endDate)) reason = "absence";
    else if (
      !schedule.some(
        (interval) =>
          interval.weekday === weekday &&
          start >= toMinutes(interval.start) &&
          start + duration <= toMinutes(interval.end)
      )
    ) {
      reason = "outside_schedule";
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
  });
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
    await session.endSession();
  }
};

const getDoctorSchedule = async ({ doctorId }) => {
  const doctor = await Doctor.findById(doctorId).select("weeklySchedule slotDurationMinutes").lean();
  if (!doctor) throw doctorNotFound();
  return toSchedule(doctor);
};

const updateDoctorSchedule = async ({ doctorId, body, actorId = null }) => {
  const { weeklySchedule, slotDurationMinutes, errors } = parseScheduleBody(body);
  if (errors.length) throw validationError(errors);
  checkScheduleRules(weeklySchedule, await getClinicHours());

  const schedule = await runInTransaction(async (session) => {
    const doctor = await Doctor.findById(doctorId).session(session);
    if (!doctor) throw doctorNotFound();
    const before = toSchedule(doctor);
    const changed = [];
    if (JSON.stringify(before.weeklySchedule) !== JSON.stringify(weeklySchedule)) {
      doctor.weeklySchedule = weeklySchedule;
      changed.push("weeklySchedule");
    }
    if (slotDurationMinutes !== undefined && before.slotDurationMinutes !== slotDurationMinutes) {
      doctor.slotDurationMinutes = slotDurationMinutes;
      changed.push("slotDurationMinutes");
    }
    if (changed.length) {
      await doctor.save({ session });
      await recordAdminAction({
        actorUserId: actorId,
        action: "doctor.schedule_update",
        targetType: "Doctor",
        targetId: doctor._id,
        meta: { fields: changed },
      }, { session });
    }
    return toSchedule(doctor);
  });

  return { schedule, conflicts: await findDoctorConflicts(doctorId) };
};

// Optional ?from=&to= (clinic-local date keys): absences overlapping that range.
const listAbsences = async ({ doctorId, from, to }) => {
  const errors = [];
  if (from !== undefined && from !== "" && !isValidDateKey(from)) {
    errors.push({ field: "from", message: "Must be a date YYYY-MM-DD" });
  }
  if (to !== undefined && to !== "" && !isValidDateKey(to)) {
    errors.push({ field: "to", message: "Must be a date YYYY-MM-DD" });
  }
  if (errors.length) throw validationError(errors);
  if (!(await Doctor.exists({ _id: doctorId }))) throw doctorNotFound();

  const filter = { doctorId };
  if (from) filter.endDate = { $gte: from };
  if (to) filter.startDate = { $lte: to };
  const absences = await DoctorAbsence.find(filter).sort({ startDate: 1, _id: 1 }).lean();
  return absences.map(toAbsence);
};

const createAbsence = async ({ doctorId, body, actorId = null }) => {
  const { startDate, endDate, reason, errors } = parseAbsenceBody(body);
  if (errors.length) throw validationError(errors);

  const absence = await runInTransaction(async (session) => {
    if (!(await Doctor.exists({ _id: doctorId }).session(session))) throw doctorNotFound();
    const [created] = await DoctorAbsence.create(
      [{ doctorId, startDate, endDate, reason, createdBy: actorId }],
      { session }
    );
    await recordAdminAction({
      actorUserId: actorId,
      action: "doctor.absence_create",
      targetType: "Doctor",
      targetId: doctorId,
      meta: { absenceId: String(created._id), startDate, endDate },
    }, { session });
    return created;
  });

  return { absence: toAbsence(absence), conflicts: await findDoctorConflicts(doctorId) };
};

const deleteAbsence = async ({ doctorId, absenceId, actorId = null }) => {
  const notFound = scheduleError(404, "ABSENCE_NOT_FOUND", "Absence not found");
  if (!mongoose.Types.ObjectId.isValid(absenceId)) throw notFound;

  await runInTransaction(async (session) => {
    const absence = await DoctorAbsence.findOneAndDelete({ _id: absenceId, doctorId }, { session });
    if (!absence) throw notFound;
    await recordAdminAction({
      actorUserId: actorId,
      action: "doctor.absence_delete",
      targetType: "Doctor",
      targetId: doctorId,
      meta: { absenceId: String(absence._id), startDate: absence.startDate, endDate: absence.endDate },
    }, { session });
  });

  return { conflicts: await findDoctorConflicts(doctorId) };
};

module.exports = {
  parseScheduleBody,
  findDoctorConflicts,
  getDoctorSchedule,
  updateDoctorSchedule,
  listAbsences,
  createAbsence,
  deleteAbsence,
};
