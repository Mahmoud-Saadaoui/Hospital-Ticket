const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const AuthIdentity = require("../models/AuthIdentity");
const AuthToken = require("../models/AuthToken");
const ContactRegistry = require("../models/ContactRegistry");
const NotificationDelivery = require("../models/NotificationDelivery");
const { resolveUserRoles } = require("./scopeService");
const { revokeUserSessions } = require("./refreshSessionService");
const { transitionAppointmentStatus } = require("./appointmentService");
const { verifyGoogleCredential } = require("./googleAuthService");
const { recordAdminAction } = require("./auditService");
const { isPrivileged } = User;

// T43 (D13): data export and account deletion. Deletion anonymizes instead of
// removing, so past appointments keep their history without naming anyone.
const ANONYMIZED_NAME = "Anonymized";
const ANONYMIZED_EMAIL_DOMAIN = "anonymized.invalid";
const ANONYMIZED_RECIPIENT = `recipient@${ANONYMIZED_EMAIL_DOMAIN}`;
const DELETION_REASON = "account_deleted";

const privacyError = (code, message) => Object.assign(new Error(message), { code });

// ---------- export ----------

const toIso = (date) => (date ? new Date(date).toISOString() : null);

const exportOwnData = async (userId) => {
  const user = await User.findById(userId).lean();
  if (!user) throw privacyError("USER_NOT_FOUND", "User not found");
  const profile = await PatientProfile.findOne({ userId: user._id }).lean();
  const appointments = profile
    ? await Appointment.find({ patientProfileId: profile._id })
        .select("appointmentDateUtc durationMinutes status source doctorId specialtyId createdAt cancelledAt completedAt noShowAt checkedInAt")
        .populate("doctorId", "fullName")
        .populate("specialtyId", "name")
        .sort({ appointmentDateUtc: 1 })
        .lean()
    : [];

  // Only the caller's own fields and doctor directory names: no staff or
  // other patients appear, and no secret (password, tokens, barcode).
  return {
    exportedAt: new Date().toISOString(),
    account: {
      id: String(user._id),
      name: user.name,
      email: user.email || null,
      emailVerified: user.emailVerified === true,
      phone: user.phone || null,
      roles: resolveUserRoles(user),
      createdAt: toIso(user.createdAt),
    },
    profile: profile
      ? {
          id: String(profile._id),
          firstName: profile.firstName,
          lastName: profile.lastName || "",
          email: profile.email || null,
          phone: profile.phone || null,
          source: profile.source,
          createdAt: toIso(profile.createdAt),
        }
      : null,
    appointments: appointments.map((row) => ({
      id: String(row._id),
      date: toIso(row.appointmentDateUtc),
      durationMinutes: row.durationMinutes,
      status: row.status,
      source: row.source,
      doctor: row.doctorId?.fullName || null,
      specialty: row.specialtyId?.name || null,
      bookedAt: toIso(row.createdAt),
      checkedInAt: toIso(row.checkedInAt),
      completedAt: toIso(row.completedAt),
      cancelledAt: toIso(row.cancelledAt),
      noShowAt: toIso(row.noShowAt),
    })),
    consent: user.consent
      ? { version: user.consent.version, acceptedAt: toIso(user.consent.acceptedAt) }
      : null,
  };
};

// ---------- anonymization ----------

// Cancels the profile's active appointments that have not started yet, with
// no email: the person asked to leave. Each cancel is audited by the transition.
const cancelFutureAppointments = async (profileId, { actorUserId, now }) => {
  const rows = await Appointment.find({
    patientProfileId: profileId,
    status: { $in: ["booked", "checked_in"] },
    appointmentDateUtc: { $gte: now },
  })
    .select("_id")
    .lean();
  let cancelled = 0;
  for (const row of rows) {
    try {
      await transitionAppointmentStatus({
        appointmentId: row._id,
        toStatus: "cancelled",
        actorUserId,
        reason: DELETION_REASON,
        source: "api",
        now,
      });
      cancelled += 1;
    } catch (error) {
      // Changed status meanwhile (checked in, cancelled...): nothing to do.
      if (error?.code !== "INVALID_STATUS_TRANSITION") throw error;
    }
  }
  return cancelled;
};

const runInTransaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => work(session));
  } finally {
    await session.endSession();
  }
};

// Wipes every name, email and phone of one patient (profile and, if linked,
// account). Appointments stay linked to the profile, which now names nobody.
const anonymizePatient = async ({ profile, user, actorUserId, now = new Date() }) => {
  const cancelledAppointments = profile
    ? await cancelFutureAppointments(profile._id, { actorUserId, now })
    : 0;

  const originalEmails = [user?.email, user?.emailNormalized, profile?.email].filter(Boolean);
  const appointmentIds = profile
    ? (await Appointment.find({ patientProfileId: profile._id }).select("_id").lean()).map((row) => row._id)
    : [];

  await runInTransaction(async (session) => {
    if (profile) {
      await PatientProfile.updateOne(
        { _id: profile._id },
        {
          $set: {
            firstName: ANONYMIZED_NAME,
            lastName: "",
            normalizedName: ANONYMIZED_NAME.toLowerCase(),
            phone: null,
            phoneNormalized: null,
            phoneVerified: false,
            email: null,
            emailVerified: false,
            anonymizedAt: now,
          },
        },
        { session }
      );
    }
    if (user) {
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            name: ANONYMIZED_NAME,
            // Patients need a unique email; this one names nobody and cannot receive mail.
            email: `deleted-${user._id}@${ANONYMIZED_EMAIL_DOMAIN}`,
            emailVerified: false,
            phoneNormalized: null,
            isActive: false,
            anonymizedAt: now,
          },
          $unset: { phone: "", password: "" },
        },
        { session }
      );
      await ContactRegistry.deleteMany({ ownerType: "User", ownerId: user._id }, { session });
      await AuthIdentity.deleteMany({ userId: user._id }, { session });
      await AuthToken.deleteMany({ userId: user._id }, { session });
    }
    const deliveryFilter = [
      ...(user ? [{ recipientUserId: user._id }] : []),
      ...(appointmentIds.length ? [{ appointmentId: { $in: appointmentIds } }] : []),
      ...(originalEmails.length ? [{ recipientEmail: { $in: originalEmails } }] : []),
    ];
    if (deliveryFilter.length) {
      await NotificationDelivery.updateMany(
        { $or: deliveryFilter },
        { $set: { recipientEmail: ANONYMIZED_RECIPIENT } },
        { session }
      );
    }
  });

  if (user) await revokeUserSessions(user._id, DELETION_REASON, { now });
  return { cancelledAppointments };
};

// ---------- self deletion ----------

// The caller proves it is them again: the password, or for a Google-only
// account a fresh Google credential for the linked Google user.
const assertReauthenticated = async (user, { password, googleCredential } = {}) => {
  if (typeof password === "string" && password) {
    if (!user.password || !(await bcrypt.compare(password, user.password))) {
      throw privacyError("CURRENT_PASSWORD_INVALID", "Current password is invalid");
    }
    return;
  }
  if (typeof googleCredential === "string" && googleCredential) {
    const identity = await verifyGoogleCredential(googleCredential);
    const linked = await AuthIdentity.exists({
      provider: "google",
      providerUserId: identity.sub,
      userId: user._id,
    });
    if (!linked) throw privacyError("GOOGLE_TOKEN_INVALID", "Invalid Google credential");
    return;
  }
  throw privacyError("REAUTH_REQUIRED", "Confirm your password or Google account");
};

const deleteOwnAccount = async (userId, body = {}, { now = new Date() } = {}) => {
  const user = await User.findById(userId).select("+password");
  if (!user) throw privacyError("USER_NOT_FOUND", "User not found");
  // Staff and admin accounts are managed by an admin (D3 last-admin guard).
  if (isPrivileged(resolveUserRoles(user))) {
    throw privacyError("FORBIDDEN", "This account cannot be deleted here");
  }
  await assertReauthenticated(user, body || {});
  const profile = await PatientProfile.findOne({ userId: user._id });
  return anonymizePatient({ profile, user, actorUserId: user._id, now });
};

// ---------- admin ----------

const anonymizePatientProfileByAdmin = async (profileId, { actorId, now = new Date() } = {}) => {
  const profile = await PatientProfile.findById(profileId);
  if (!profile) throw privacyError("PATIENT_NOT_FOUND", "Patient profile not found");
  const user = profile.userId ? await User.findById(profile.userId) : null;
  if (user && isPrivileged(resolveUserRoles(user))) {
    throw privacyError("FORBIDDEN", "Staff and admin accounts cannot be anonymized here");
  }
  const result = await anonymizePatient({ profile, user, actorUserId: actorId, now });
  await recordAdminAction({
    actorUserId: actorId,
    action: "patient.anonymize",
    targetType: "PatientProfile",
    targetId: profile._id,
    meta: { withAccount: Boolean(user), cancelledAppointments: result.cancelledAppointments },
  });
  return { id: String(profile._id), ...result };
};

module.exports = {
  ANONYMIZED_EMAIL_DOMAIN,
  anonymizePatient,
  anonymizePatientProfileByAdmin,
  deleteOwnAccount,
  exportOwnData,
};
