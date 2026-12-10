const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const AdminAuditLog = require("../models/AdminAuditLog");
const ClinicConfig = require("../models/ClinicConfig");
const PatientProfile = require("../models/PatientProfile");
const TicketPrintAudit = require("../models/TicketPrintAudit");
const User = require("../models/User");
const { anonymizePatient } = require("../services/privacyService");
const { recordAdminAction } = require("../services/auditService");
const { resolveUserRoles } = require("../services/scopeService");
const { logger: defaultLogger } = require("../utils/logger");

const DEFAULT_RETENTION_YEARS = 5;

const retentionCutoff = (now, years) => {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
  return cutoff;
};

// A linked account keeps the profile if it was created or used in the window.
// Staff and admin accounts are never touched here.
const accountIsActive = (user, cutoff) =>
  User.isPrivileged(resolveUserRoles(user)) ||
  user.createdAt >= cutoff ||
  (user.lastLoginAt && user.lastLoginAt >= cutoff);

// T44 (D13): anonymizes patient profiles (and their accounts) with no
// appointment and no login during retentionYears, then purges audit rows older
// than that. Idempotent: anonymized profiles are skipped, purged rows are gone.
// The summary (counts only) goes to the admin audit log with no actor.
const runRetention = async ({ now = new Date(), logger = defaultLogger } = {}) => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("_id retentionYears")
    .lean();
  const retentionYears = config?.retentionYears ?? DEFAULT_RETENTION_YEARS;
  const cutoff = retentionCutoff(now, retentionYears);

  // Profiles with an appointment held, booked, or still to come in the window.
  const recentProfileIds = await Appointment.distinct("patientProfileId", {
    $or: [{ appointmentDateUtc: { $gte: cutoff } }, { createdAt: { $gte: cutoff } }],
  });
  const candidates = await PatientProfile.find({
    _id: { $nin: recentProfileIds },
    anonymizedAt: null,
    createdAt: { $lt: cutoff },
  })
    .select("_id userId email")
    .lean();

  const summary = {
    retentionYears,
    cutoff,
    anonymizedProfiles: 0,
    anonymizedAccounts: 0,
    failed: 0,
    purgedAdminAudits: 0,
    purgedStatusAudits: 0,
    purgedPrintAudits: 0,
  };

  for (const profile of candidates) {
    const user = profile.userId
      ? await User.findById(profile.userId).select("roles createdAt lastLoginAt anonymizedAt email emailNormalized").lean()
      : null;
    if (user && accountIsActive(user, cutoff)) continue;
    try {
      await anonymizePatient({ profile, user, actorUserId: null, now });
      summary.anonymizedProfiles += 1;
      if (user && !user.anonymizedAt) summary.anonymizedAccounts += 1;
    } catch (error) {
      // One bad record must not stop the run; the next run retries it.
      summary.failed += 1;
      logger.error("retention job: anonymization failed", { profileId: String(profile._id), code: error?.code });
    }
  }

  const [admin, status, print] = await Promise.all([
    AdminAuditLog.deleteMany({ at: { $lt: cutoff } }),
    AppointmentStatusAudit.deleteMany({ createdAt: { $lt: cutoff } }),
    TicketPrintAudit.deleteMany({ createdAt: { $lt: cutoff } }),
  ]);
  summary.purgedAdminAudits = admin.deletedCount;
  summary.purgedStatusAudits = status.deletedCount;
  summary.purgedPrintAudits = print.deletedCount;

  await recordAdminAction({
    actorUserId: null,
    action: "retention.run",
    targetType: "ClinicConfig",
    targetId: config?._id ?? null,
    meta: summary,
  });
  return summary;
};

module.exports = { runRetention, retentionCutoff, DEFAULT_RETENTION_YEARS };
