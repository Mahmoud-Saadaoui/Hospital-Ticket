const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const { resolveUserScope } = require("./scopeService");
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

// Appointments created before specialtyId was stored only carry the doctor,
// so a specialty filter also matches those through the doctor's specialty.
const specialtyFilter = async (specialtyIds) => {
  const doctors = await Doctor.find({ specialtyId: { $in: specialtyIds } })
    .select("_id")
    .lean();
  return {
    $or: [
      { specialtyId: { $in: specialtyIds } },
      { specialtyId: null, doctor: { $in: doctors.map((doctor) => doctor._id) } },
    ],
  };
};

// q matches the barcode token exactly, or the patient name / phone digits.
const searchFilter = async (q) => {
  const clauses = [{ barcode: q }, { barcodeToken: q }, { legacyBarcode: q }];
  const name = q.toLowerCase().replace(/\s+/g, " ");
  const digits = q.replace(/\D/g, "");
  const profileOr = [];
  const userOr = [];
  if (name.length >= 2) {
    const pattern = new RegExp(escapeRegex(name), "i");
    profileOr.push({ normalizedName: pattern });
    userOr.push({ name: pattern });
  }
  if (digits.length >= 4) {
    const pattern = new RegExp(escapeRegex(digits));
    profileOr.push({ phoneNormalized: pattern });
    userOr.push({ phoneNormalized: pattern });
  }
  if (profileOr.length) {
    const [profiles, users] = await Promise.all([
      PatientProfile.find({ $or: profileOr }).select("_id").limit(MAX_SEARCH_MATCHES).lean(),
      User.find({ $or: userOr }).select("_id").limit(MAX_SEARCH_MATCHES).lean(),
    ]);
    if (profiles.length) {
      clauses.push({ patientProfileId: { $in: profiles.map((profile) => profile._id) } });
    }
    if (users.length) clauses.push({ patient: { $in: users.map((user) => user._id) } });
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
  const user = appointment.patient;
  const specialty = appointment.specialtyId || appointment.doctor?.specialtyId || null;
  return {
    _id: appointment._id,
    appointmentDate: appointment.appointmentDate,
    status: appointment.status,
    source: appointment.source,
    barcode: appointment.barcode,
    followUpOf: appointment.followUpOf || null,
    patient: {
      profileId: profile?._id || null,
      name: personName(profile) || user?.name || null,
      phone: maskPhone(profile?.phoneNormalized || profile?.phone || user?.phone),
    },
    doctor: appointment.doctor
      ? { _id: appointment.doctor._id, fullName: appointment.doctor.fullName }
      : null,
    specialty: specialty?._id
      ? { _id: specialty._id, key: specialty.key, name: specialty.name }
      : null,
  };
};

/**
 * Scoped, paginated appointment list for the staff and admin workspace.
 * Admin and single-specialty clinics see everything; staff in a multi-specialty
 * clinic see only their specialties. Counts ignore the status filter so the
 * dashboard can show every status tab.
 */
const listWorkspace = async ({ actor, query }) => {
  const params = parseQuery(query);
  const scope = await resolveUserScope(actor);

  const clauses = [];
  if (params.specialtyId) {
    if (!scope.canAccessSpecialty(params.specialtyId)) {
      throw errorWithCode("WRONG_DEPARTMENT", "Specialty is outside your department", 403);
    }
    clauses.push(await specialtyFilter([params.specialtyId]));
  } else if (!scope.allSpecialties) {
    const ids = scope.specialtyIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    clauses.push(await specialtyFilter(ids));
  }
  if (params.date) clauses.push({ clinicLocalDateKey: params.date });
  if (params.doctorId) clauses.push({ doctor: params.doctorId });
  if (params.q) clauses.push(await searchFilter(params.q));

  const baseFilter = clauses.length ? { $and: clauses } : {};
  const listFilter = params.status
    ? { $and: [...clauses, { status: params.status }] }
    : baseFilter;
  const sort = params.date ? { appointmentDate: 1, _id: 1 } : { appointmentDate: -1, _id: -1 };

  const [appointments, total, grouped] = await Promise.all([
    Appointment.find(listFilter)
      .sort(sort)
      .skip((params.page - 1) * params.limit)
      .limit(params.limit)
      .select(
        "appointmentDate status source barcode followUpOf doctor patient patientProfileId specialtyId"
      )
      .populate({
        path: "doctor",
        select: "fullName specialtyId",
        populate: { path: "specialtyId", select: "key name" },
      })
      .populate("patientProfileId", "firstName lastName phone phoneNormalized")
      .populate("patient", "name phone")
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

module.exports = { listWorkspace, maskPhone, escapeRegex, STATUSES, DEFAULT_LIMIT, MAX_LIMIT };
