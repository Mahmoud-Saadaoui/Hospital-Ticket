const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const { resolveUserScope } = require("./scopeService");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const PatientProfile = require("../models/PatientProfile");

const OCCUPYING_STATUSES = new Set(["booked", "checked_in"]);
const ALLOWED_TRANSITIONS = {
  booked: new Set(["checked_in", "cancelled", "no_show"]),
  checked_in: new Set(["completed", "cancelled"]),
  completed: new Set(),
  cancelled: new Set(),
  no_show: new Set(),
};

const errorWithCode = (code, message, status) =>
  Object.assign(new Error(message), { code, status });

const STATUS_FIELDS = {
  checked_in: ["checkedInAt", "checkedInBy"],
  completed: ["completedAt", "completedBy"],
  cancelled: ["cancelledAt", "cancelledBy"],
  no_show: ["noShowAt", "noShowBy"],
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

// Conditional atomic update ({_id, status: from}) and its audit, in one
// transaction. A concurrent transition makes the loser fail with
// INVALID_STATUS_TRANSITION, so exactly one audit is written.
const transitionAppointmentStatus = ({
  appointmentId,
  toStatus,
  actorUserId = null,
  reason = null,
  source = "api",
  now = new Date(),
}) =>
  runInTransaction(async (session) => {
    const current = await Appointment.findById(appointmentId)
      .select("status")
      .session(session)
      .lean();
    if (!current) {
      throw errorWithCode("APPOINTMENT_NOT_FOUND", "Appointment not found", 404);
    }
    const fromStatus = current.status;
    if (!ALLOWED_TRANSITIONS[fromStatus]?.has(toStatus)) {
      throw errorWithCode(
        "INVALID_STATUS_TRANSITION",
        "Invalid appointment status transition",
        409
      );
    }

    const update = { status: toStatus, occupiesSlot: OCCUPYING_STATUSES.has(toStatus) };
    const [atField, byField] = STATUS_FIELDS[toStatus] || [];
    if (atField) {
      update[atField] = now;
      update[byField] = actorUserId;
    }
    if (toStatus === "cancelled") update.cancelReason = reason;

    const appointment = await Appointment.findOneAndUpdate(
      { _id: appointmentId, status: fromStatus },
      { $set: update },
      { new: true, session }
    );
    if (!appointment) {
      throw errorWithCode(
        "INVALID_STATUS_TRANSITION",
        "Invalid appointment status transition",
        409
      );
    }

    await AppointmentStatusAudit.create(
      [
        {
          appointmentId: appointment._id,
          fromStatus,
          toStatus,
          actorUserId,
          reason,
          source,
          createdAt: now,
          updatedAt: now,
        },
      ],
      { session, timestamps: false }
    );
    return appointment;
  });

const DEFAULT_CANCELLATION_CUTOFF_HOURS = 24;
const CANCEL_REASON_MAX_LENGTH = 500;

const getCancellationCutoffHours = async () => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("cancellationCutoffHours")
    .lean();
  const hours = config?.cancellationCutoffHours;
  return Number.isFinite(hours) && hours >= 0 ? hours : DEFAULT_CANCELLATION_CUTOFF_HOURS;
};

const isAppointmentOwner = (appointment, userId) =>
  Boolean(appointment.patientProfileId?.userId) &&
  String(appointment.patientProfileId.userId) === String(userId);

// Admin: always. Staff: within their specialty scope. Owner (patient): only
// before the clinic cutoff. Anyone else: CANNOT_CANCEL_APPOINTMENT.
const cancelAppointment = async ({ appointmentId, actor, reason, now = new Date() }) => {
  if (reason !== undefined && reason !== null && typeof reason !== "string") {
    throw errorWithCode("VALIDATION_ERROR", "Reason must be a string", 400);
  }
  const cleanReason = reason?.trim().slice(0, CANCEL_REASON_MAX_LENGTH) || null;

  const appointment = await Appointment.findById(appointmentId)
    .select("status patientProfileId specialtyId appointmentDateUtc")
    .populate("patientProfileId", "userId")
    .lean();
  if (!appointment) {
    throw errorWithCode("APPOINTMENT_NOT_FOUND", "Appointment not found", 404);
  }

  const roles = actor?.roles || [];
  if (!roles.includes("admin")) {
    let staffInScope = false;
    if (roles.includes("staff")) {
      const scope = await resolveUserScope(actor.user);
      staffInScope = scope.canAccessSpecialty(appointment.specialtyId);
    }
    if (!staffInScope) {
      if (isAppointmentOwner(appointment, actor?.userId)) {
        const cutoffHours = await getCancellationCutoffHours();
        const startsAt = new Date(appointment.appointmentDateUtc);
        if (startsAt.getTime() - now.getTime() < cutoffHours * 60 * 60 * 1000) {
          throw errorWithCode(
            "CANCELLATION_CUTOFF_PASSED",
            "Cancellation cutoff has passed",
            409
          );
        }
      } else if (roles.includes("staff")) {
        throw errorWithCode("WRONG_DEPARTMENT", "Appointment is outside your department", 403);
      } else {
        throw errorWithCode("CANNOT_CANCEL_APPOINTMENT", "You cannot cancel this appointment", 403);
      }
    }
  }

  return transitionAppointmentStatus({
    appointmentId,
    toStatus: "cancelled",
    actorUserId: actor?.userId || null,
    reason: cleanReason,
    source: "api",
    now,
  });
};

const MY_APPOINTMENT_FIELDS =
  "appointmentDateUtc status source barcodeToken doctorId cancelledAt completedAt";

// API shape for the patient's own list. Ticket images come from
// GET /appointment/:id/ticket-image, not from this payload.
const toMyAppointment = (row, canCancel) => ({
  _id: row._id,
  appointmentDate: row.appointmentDateUtc,
  status: row.status,
  source: row.source,
  barcodeToken: row.barcodeToken,
  doctor: row.doctorId?._id ? row.doctorId : null,
  cancelledAt: row.cancelledAt || null,
  completedAt: row.completedAt || null,
  canCancel,
});

// Every appointment of the current user's patient profile, whoever booked it.
// Upcoming: still active (booked and not yet started, or checked in). Past:
// everything else, newest first. canCancel mirrors the owner rule in
// cancelAppointment so the UI never offers a cancel the API would refuse.
const listMyAppointments = async ({ userId, now = new Date() }) => {
  const cutoffHours = await getCancellationCutoffHours();
  const profile = await PatientProfile.findOne({ userId }).select("_id").lean();
  if (!profile) {
    return { upcoming: [], past: [], cancellationCutoffHours: cutoffHours };
  }

  const rows = await Appointment.find({ patientProfileId: profile._id })
    .select(MY_APPOINTMENT_FIELDS)
    .populate("doctorId", "fullName specialty specialtyId")
    .sort({ appointmentDateUtc: 1 })
    .lean();

  const cutoffMs = cutoffHours * 60 * 60 * 1000;
  const upcoming = [];
  const past = [];
  for (const row of rows) {
    const startsAt = new Date(row.appointmentDateUtc).getTime();
    const isUpcoming =
      row.status === "checked_in" || (row.status === "booked" && startsAt >= now.getTime());
    const canCancel = row.status === "booked" && startsAt - now.getTime() >= cutoffMs;
    (isUpcoming ? upcoming : past).push(toMyAppointment(row, canCancel));
  }
  past.reverse();

  return { upcoming, past, cancellationCutoffHours: cutoffHours };
};

module.exports = {
  OCCUPYING_STATUSES,
  ALLOWED_TRANSITIONS,
  DEFAULT_CANCELLATION_CUTOFF_HOURS,
  transitionAppointmentStatus,
  cancelAppointment,
  listMyAppointments,
};
