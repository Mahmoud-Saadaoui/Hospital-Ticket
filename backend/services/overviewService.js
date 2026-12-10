const Appointment = require("../models/Appointment");
const AdminAuditLog = require("../models/AdminAuditLog");
const ClinicConfig = require("../models/ClinicConfig");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const User = require("../models/User");
const { DEFAULT_TIMEZONE } = require("../config/clinic");
const { getClinicDateKey } = require("../utils/timezone");
const { STATUSES } = require("./workspaceService");

const LOAD_DAYS = 7;
const NO_SHOW_WINDOW_DAYS = 30;
// Past appointments that were resolved one way or the other. Cancelled ones
// are not counted: the patient was never expected.
const NO_SHOW_BASE = ["checked_in", "completed", "no_show"];

// "YYYY-MM-DD" + n days, on the calendar (no timezone involved).
const addDays = (dateKey, days) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};

const emptyCounts = () => {
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  counts.total = 0;
  return counts;
};

const addCount = (counts, status, count) => {
  if (!(status in counts) || status === "total") return;
  counts[status] += count;
  counts.total += count;
};

const toSpecialty = (specialty) =>
  specialty ? { _id: specialty._id, key: specialty.key, name: specialty.name } : null;

const todayOverview = async (today) => {
  const grouped = await Appointment.aggregate([
    { $match: { clinicLocalDateKey: today } },
    {
      $group: {
        _id: { status: "$status", specialtyId: "$specialtyId" },
        count: { $sum: 1 },
      },
    },
  ]);

  const counts = emptyCounts();
  const bySpecialtyId = new Map();
  for (const { _id, count } of grouped) {
    addCount(counts, _id.status, count);
    const key = _id.specialtyId ? String(_id.specialtyId) : "";
    if (!bySpecialtyId.has(key)) bySpecialtyId.set(key, emptyCounts());
    addCount(bySpecialtyId.get(key), _id.status, count);
  }

  const ids = [...bySpecialtyId.keys()].filter(Boolean);
  const specialties = await Specialty.find({ _id: { $in: ids } })
    .select("key name displayOrder")
    .lean();
  const byId = new Map(specialties.map((s) => [String(s._id), s]));
  const bySpecialty = [...bySpecialtyId.entries()]
    .map(([id, specialtyCounts]) => ({
      specialty: toSpecialty(byId.get(id)),
      counts: specialtyCounts,
      order: byId.get(id)?.displayOrder ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort((a, b) => a.order - b.order || b.counts.total - a.counts.total)
    .map(({ specialty, counts: specialtyCounts }) => ({ specialty, counts: specialtyCounts }));

  return { date: today, counts, bySpecialty };
};

// Appointments still expected on each of the next 7 days (tomorrow first).
const upcomingLoad = async (today) => {
  const days = Array.from({ length: LOAD_DAYS }, (_, index) => addDays(today, index + 1));
  const grouped = await Appointment.aggregate([
    { $match: { clinicLocalDateKey: { $in: days }, status: { $ne: "cancelled" } } },
    { $group: { _id: "$clinicLocalDateKey", count: { $sum: 1 } } },
  ]);
  const byDay = new Map(grouped.map(({ _id, count }) => [_id, count]));
  return days.map((date) => ({ date, count: byDay.get(date) || 0 }));
};

// The last 30 clinic days, today excluded (today is still in progress).
const noShowRate = async (today) => {
  const from = addDays(today, -NO_SHOW_WINDOW_DAYS);
  const grouped = await Appointment.aggregate([
    {
      $match: {
        clinicLocalDateKey: { $gte: from, $lt: today },
        status: { $in: NO_SHOW_BASE },
      },
    },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const total = grouped.reduce((sum, { count }) => sum + count, 0);
  const noShow = grouped.find(({ _id }) => _id === "no_show")?.count || 0;
  return {
    days: NO_SHOW_WINDOW_DAYS,
    from,
    to: addDays(today, -1),
    noShow,
    total,
    rate: total ? noShow / total : null,
  };
};

const hasText = (value) => typeof value === "string" && value.trim() !== "";

// Each item is { key, done }. The frontend owns the labels and links.
const setupChecklist = async (config) => {
  const [hoursEdited, specialties, doctors, staff] = await Promise.all([
    AdminAuditLog.exists({ action: "clinic.hours_update" }),
    Specialty.countDocuments({ active: true }),
    Doctor.find({ status: "active" }).select("weeklySchedule").lean(),
    User.countDocuments({ roles: "staff", isActive: true, anonymizedAt: null }),
  ]);
  const languages = ["fr", "en", "ar"];
  const name = config?.name || {};
  const contact = config?.contact || {};
  const privacy = config?.privacyPolicy || {};
  const scheduled = doctors.filter((doctor) => doctor.weeklySchedule?.length > 0).length;

  const items = [
    {
      key: "settings",
      done:
        languages.some((language) => hasText(name[language])) &&
        [contact.phone, contact.email, contact.address].some(hasText),
    },
    { key: "logo", done: hasText(config?.logo?.url) },
    { key: "hours", done: Boolean(hoursEdited) },
    { key: "specialties", done: specialties > 0 },
    // Every active doctor needs a schedule: one without it offers no slot.
    { key: "doctors", done: doctors.length > 0 && scheduled === doctors.length },
    { key: "staff", done: staff > 0 },
    { key: "privacy", done: languages.some((language) => hasText(privacy[language])) },
  ];
  return { complete: items.every((item) => item.done), items };
};

/**
 * T45: admin overview. Today's counts per status and per specialty, the load
 * of the next 7 days, the no-show rate of the last 30 days, and the setup
 * checklist. Dates are clinic-local.
 */
const getAdminOverview = async ({ now = new Date() } = {}) => {
  const config = await ClinicConfig.findOne()
    .select("timezone name contact logo.url privacyPolicy")
    .lean();
  const today = getClinicDateKey(now, config?.timezone || DEFAULT_TIMEZONE);
  const [todayData, next7Days, noShow, checklist] = await Promise.all([
    todayOverview(today),
    upcomingLoad(today),
    noShowRate(today),
    setupChecklist(config),
  ]);
  return { today: todayData, next7Days, noShow, checklist };
};

module.exports = { getAdminOverview, addDays };
