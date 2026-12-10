const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const { resolveUserScope } = require("./scopeService");
const { findScheduleConflicts } = require("./clinicScheduleService");
const { findDoctorConflicts } = require("./doctorScheduleService");
require("../models/Specialty");

const STATUSES = ["booked", "checked_in", "completed", "cancelled", "no_show"];
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_QUERY_LENGTH = 100;
// Upper bound on patient ids a text search can expand to.
const MAX_SEARCH_MATCHES = 500;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const errorWithCode = (code, message, status) =>
  Object.assign(new Error(message), { code, status });
const invalid = (message) => errorWithCode("VALIDATION_ERROR", message, 400);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isPresent = (value) => value !== undefined && value !== null && value !== "";

const parseObjectId = (value, field) => {
  if (!isPresent(value)) return null;
  if (typeof value !== "string" || !mongoose.Types.ObjectId.isValid(value)) {
    throw invalid(`Invalid ${field}`);
  }
  return new mongoose.Types.ObjectId(value);
};

const parsePositiveInt = (value, field, fallback) => {
  if (!isPresent(value)) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw invalid(`Invalid ${field}`);
  return number;
};

const parseQuery = (query = {}) => {
  const { date, status, q } = query;
  if (isPresent(date) && (typeof date !== "string" || !DATE_KEY.test(date))) {
    throw invalid("Invalid date");
  }
  if (isPresent(status) && !STATUSES.includes(status)) {
    throw invalid("Invalid status");
  }
  if (isPresent(q) && typeof q !== "string") throw invalid("Invalid search");
  return {
    date: isPresent(date) ? date : null,
    status: isPresent(status) ? status : null,
    specialtyId: parseObjectId(query.specialtyId, "specialtyId"),
    doctorId: parseObjectId(query.doctorId, "doctorId"),
    q: isPresent(q) ? q.trim().slice(0, MAX_QUERY_LENGTH) : "",
    page: parsePositiveInt(query.page, "page", 1),
    limit: Math.min(parsePositiveInt(query.limit, "limit", DEFAULT_LIMIT), MAX_LIMIT),
  };
};

const specialtyFilter = (specialtyIds) => ({ specialtyId: { $in: specialtyIds } });

// q matches the barcode token exactly, or the patient name / phone digits.
const searchFilter = async (q) => {
  const clauses = [{ barcodeToken: q }];
  const name = q.toLowerCase().replace(/\s+/g, " ");
  const digits = q.replace(/\D/g, "");
  const profileOr = [];
  const accountOr = [];
  if (name.length >= 2) {
    const pattern = new RegExp(escapeRegex(name), "i");
    profileOr.push({ normalizedName: pattern });
    accountOr.push({ name: pattern });
  }
  if (digits.length >= 4) {
    const pattern = new RegExp(escapeRegex(digits));
    profileOr.push({ phoneNormalized: pattern });
    accountOr.push({ phoneNormalized: pattern });
  }
  if (profileOr.length) {
    // A profile linked to an account also matches through the account's name or phone.
    const users = await User.find({ $or: accountOr }).select("_id").limit(MAX_SEARCH_MATCHES).lean();
    if (users.length) profileOr.push({ userId: { $in: users.map((user) => user._id) } });
    const profiles = await PatientProfile.find({ $or: profileOr })
      .select("_id")
      .limit(MAX_SEARCH_MATCHES)
      .lean();
    if (profiles.length) {
      clauses.push({ patientProfileId: { $in: profiles.map((profile) => profile._id) } });
    }
  }
  return { $or: clauses };
};

const maskPhone = (phone) => {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, "");
  if (digits.length <= 3) return "*".repeat(digits.length);
  return `${"*".repeat(digits.length - 3)}${digits.slice(-3)}`;
};

const personName = (profile) =>
  profile ? `${profile.firstName || ""} ${profile.lastName || ""}`.trim() || null : null;

// Names and a masked phone only: no email, no full phone, no barcode images.
const toItem = (appointment) => {
  const profile = appointment.patientProfileId;
  const doctor = appointment.doctorId;
  const specialty = appointment.specialtyId || null;
  return {
    _id: appointment._id,
    appointmentDate: appointment.appointmentDateUtc,
    status: appointment.status,
    source: appointment.source,
    barcodeToken: appointment.barcodeToken,
    followUpOf: appointment.followUpOf || null,
    patient: {
      profileId: profile?._id || null,
      name: personName(profile),
      phone: maskPhone(profile?.phoneNormalized || profile?.phone),
    },
    doctor: doctor?._id ? { _id: doctor._id, fullName: doctor.fullName } : null,
    specialty: specialty?._id
      ? { _id: specialty._id, key: specialty.key, name: specialty.name }
      : null,
  };
};

const parseConflictsFlag = (value) => {
  if (!isPresent(value) || value === "false") return false;
  if (value === "true") return true;
  throw invalid("Invalid conflicts");
};

// T41: upcoming slot-holding appointments that the current clinic hours,
// closures, doctor schedules or absences no longer allow. A clinic reason
// (closure, closed day, outside hours) wins over a doctor reason. Same scope,
// specialtyId and doctorId filters as the workspace; sorted by date.
const listConflicts = async ({ actor, query, now = new Date() }) => {
  const params = parseQuery(query);
  const scope = await resolveUserScope(actor);
  if (params.specialtyId && !scope.canAccessSpecialty(params.specialtyId)) {
    throw errorWithCode("WRONG_DEPARTMENT", "Specialty is outside your department", 403);
  }

  const byId = new Map();
  for (const conflict of await findScheduleConflicts({ now })) {
    byId.set(conflict.appointmentId, conflict);
  }
  const doctorIds = params.doctorId
    ? [params.doctorId]
    : await Appointment.distinct("doctorId", {
        occupiesSlot: true,
        appointmentDateUtc: { $gte: now },
      });
  for (const doctorId of doctorIds) {
    for (const conflict of await findDoctorConflicts(doctorId, { now })) {
      if (!byId.has(conflict.appointmentId)) byId.set(conflict.appointmentId, conflict);
    }
  }

  const conflicts = [...byId.values()]
    .filter((c) => !params.doctorId || c.doctorId === String(params.doctorId))
    .filter((c) => !params.specialtyId || c.specialtyId === String(params.specialtyId))
    .filter((c) => scope.allSpecialties || (c.specialtyId && scope.canAccessSpecialty(c.specialtyId)))
    .sort(
      (a, b) =>
        new Date(a.appointmentDateUtc) - new Date(b.appointmentDateUtc) ||
        a.appointmentId.localeCompare(b.appointmentId)
    );

  const total = conflicts.length;
  const pageRows = conflicts.slice((params.page - 1) * params.limit, params.page * params.limit);
  const reasons = new Map(pageRows.map((c) => [c.appointmentId, c.reason]));
  const appointments = await Appointment.find({ _id: { $in: pageRows.map((c) => c.appointmentId) } })
    .select(
      "appointmentDateUtc status source barcodeToken followUpOf doctorId patientProfileId specialtyId"
    )
    .populate("doctorId", "fullName")
    .populate("patientProfileId", "firstName lastName phone phoneNormalized")
    .populate("specialtyId", "key name")
    .lean();
  const rows = new Map(appointments.map((a) => [String(a._id), a]));

  return {
    items: pageRows
      .filter((c) => rows.has(c.appointmentId))
      .map((c) => ({ ...toItem(rows.get(c.appointmentId)), conflictReason: reasons.get(c.appointmentId) })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.ceil(total / params.limit),
    },
  };
};

/**
 * Scoped, paginated appointment list for the staff and admin workspace.
 * Admin and single-specialty clinics see everything; staff in a multi-specialty
 * clinic see only their specialties. Counts ignore the status filter so the
 * dashboard can show every status tab.
 */
const listWorkspace = async ({ actor, query }) => {
  if (parseConflictsFlag(query?.conflicts)) return listConflicts({ actor, query });
  const params = parseQuery(query);
  const scope = await resolveUserScope(actor);

  const clauses = [];
  if (params.specialtyId) {
    if (!scope.canAccessSpecialty(params.specialtyId)) {
      throw errorWithCode("WRONG_DEPARTMENT", "Specialty is outside your department", 403);
    }
    clauses.push(specialtyFilter([params.specialtyId]));
  } else if (!scope.allSpecialties) {
    const ids = scope.specialtyIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    clauses.push(specialtyFilter(ids));
  }
  if (params.date) clauses.push({ clinicLocalDateKey: params.date });
  if (params.doctorId) clauses.push({ doctorId: params.doctorId });
  if (params.q) clauses.push(await searchFilter(params.q));

  const baseFilter = clauses.length ? { $and: clauses } : {};
  const listFilter = params.status
    ? { $and: [...clauses, { status: params.status }] }
    : baseFilter;
  const sort = params.date
    ? { appointmentDateUtc: 1, _id: 1 }
    : { appointmentDateUtc: -1, _id: -1 };

  const [appointments, total, grouped] = await Promise.all([
    Appointment.find(listFilter)
      .sort(sort)
      .skip((params.page - 1) * params.limit)
      .limit(params.limit)
      .select(
        "appointmentDateUtc status source barcodeToken followUpOf doctorId patientProfileId specialtyId"
      )
      .populate("doctorId", "fullName")
      .populate("patientProfileId", "firstName lastName phone phoneNormalized")
      .populate("specialtyId", "key name")
      .lean(),
    Appointment.countDocuments(listFilter),
    Appointment.aggregate([
      { $match: baseFilter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const { _id, count } of grouped) {
    if (_id in counts) counts[_id] = count;
  }
  counts.total = STATUSES.reduce((sum, status) => sum + counts[status], 0);

  return {
    items: appointments.map(toItem),
    counts,
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.ceil(total / params.limit),
    },
  };
};

module.exports = { listWorkspace, listConflicts, maskPhone, escapeRegex, STATUSES, DEFAULT_LIMIT, MAX_LIMIT };
