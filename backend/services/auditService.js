const mongoose = require("mongoose");
const AdminAuditLog = require("../models/AdminAuditLog");
const User = require("../models/User");

const AUDIT_ACTIONS = [
  "staff.create",
  "staff.update",
  "staff.activate",
  "staff.deactivate",
  "staff.password_reset",
  "admin.create",
  "admin.update",
  "admin.activate",
  "admin.deactivate",
  "admin.demote",
  "admin.password_reset",
  "user.deactivate",
  "doctor.create",
  "doctor.update",
  "doctor.photo_update",
  "doctor.suspend",
  "doctor.reactivate",
  "doctor.delete",
  "specialty.create",
  "specialty.update",
  "specialty.delete",
  "clinic.specialty_mode",
  "clinic.timezone",
  "clinic.setup",
  "clinic.settings_update",
  "clinic.logo_update",
  "clinic.hours_update",
  "clinic.closure_create",
  "clinic.closure_delete",
  "doctor.schedule_update",
  "doctor.absence_create",
  "doctor.absence_delete",
  "patient.anonymize",
  "patient.claim_walk_in",
  "retention.run",
];

// Defence in depth: callers pass field names and flags, but a key that looks
// like a secret or a contact is dropped even if one slips in.
const FORBIDDEN_KEY = /pass|token|secret|hash|email|phone|contact/i;

const sanitizeMeta = (value) => {
  if (Array.isArray(value)) return value.map(sanitizeMeta);
  if (value instanceof mongoose.Types.ObjectId) return value;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !FORBIDDEN_KEY.test(key))
        .map(([key, item]) => [key, sanitizeMeta(item)])
    );
  }
  return value;
};

// Field names only: a changed email is recorded as "email", never its value.
const changedFields = (input = {}, allowed = []) =>
  allowed.filter((field) => input && input[field] !== undefined);

const recordAdminAction = async (
  { actorUserId = null, action, targetType, targetId = null, meta = {} },
  { session = null } = {}
) => {
  if (!AUDIT_ACTIONS.includes(action)) {
    throw new Error(`Unknown audit action: ${action}`);
  }
  const [entry] = await AdminAuditLog.create(
    [{ actorUserId, action, targetType, targetId, at: new Date(), meta: sanitizeMeta(meta) }],
    { session }
  );
  return entry;
};

const auditError = (message) => {
  const error = new Error(message);
  error.code = "VALIDATION_ERROR";
  return error;
};

const parseDate = (value, label) => {
  if (value === undefined || value === "") return undefined;
  const date = new Date(value);
  if (typeof value !== "string" || Number.isNaN(date.getTime())) {
    throw auditError(`Invalid ${label} date`);
  }
  return date;
};

const parsePositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const PAGE_LIMIT_DEFAULT = 20;
const PAGE_LIMIT_MAX = 100;

const listAuditLogs = async ({ actor, action, from, to, page, limit } = {}) => {
  const filter = {};
  if (actor !== undefined && actor !== "") {
    if (typeof actor !== "string" || !mongoose.Types.ObjectId.isValid(actor)) {
      throw auditError("Invalid actor");
    }
    filter.actorUserId = actor;
  }
  if (action !== undefined && action !== "") {
    if (!AUDIT_ACTIONS.includes(action)) throw auditError("Invalid action");
    filter.action = action;
  }
  const fromDate = parseDate(from, "from");
  const toDate = parseDate(to, "to");
  if (fromDate && toDate && fromDate > toDate) throw auditError("from must be before to");
  if (fromDate || toDate) {
    filter.at = {};
    if (fromDate) filter.at.$gte = fromDate;
    if (toDate) filter.at.$lte = toDate;
  }

  const currentPage = parsePositiveInt(page, 1);
  const pageLimit = Math.min(parsePositiveInt(limit, PAGE_LIMIT_DEFAULT), PAGE_LIMIT_MAX);

  const [entries, total] = await Promise.all([
    AdminAuditLog.find(filter)
      .sort({ at: -1, _id: -1 })
      .skip((currentPage - 1) * pageLimit)
      .limit(pageLimit)
      .lean(),
    AdminAuditLog.countDocuments(filter),
  ]);
  const actorIds = [...new Set(entries.map((e) => String(e.actorUserId || "")).filter(Boolean))];
  const actors = await User.find({ _id: { $in: actorIds } }).select("name username").lean();
  const actorsById = new Map(actors.map((user) => [String(user._id), user]));

  return {
    entries: entries.map((entry) => {
      const found = actorsById.get(String(entry.actorUserId || ""));
      return {
        ...entry,
        actor: found ? { name: found.name, username: found.username } : null,
      };
    }),
    pagination: {
      page: currentPage,
      limit: pageLimit,
      total,
      pages: Math.ceil(total / pageLimit),
    },
  };
};

module.exports = {
  AUDIT_ACTIONS,
  changedFields,
  sanitizeMeta,
  recordAdminAction,
  listAuditLogs,
};
