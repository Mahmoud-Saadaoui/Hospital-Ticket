const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const Specialty = require("../models/Specialty");
const mongoose = require("mongoose");
const { notificationService } = require("./notifications/notificationService");
const { recordAdminAction } = require("./auditService");

const auditDoctor = (actorId, action, doctorId, meta) =>
  recordAdminAction({ actorUserId: actorId, action, targetType: "Doctor", targetId: doctorId, meta });

const doctorNotFound = () => {
  const error = new Error("Doctor not found");
  error.code = "DOCTOR_NOT_FOUND";
  return error;
};

const suspendDoctor = async (
  doctorId,
  suspensionReason,
  {
    DoctorModel = Doctor,
    AppointmentModel = Appointment,
    notificationService: notifications = notificationService,
    now = new Date(),
    actorId = null,
  } = {}
) => {
  const existing = await DoctorModel.findById(doctorId);
  if (!existing) throw doctorNotFound();
  if (existing.status === "suspended") {
    const error = new Error("Doctor is already suspended");
    error.code = "DOCTOR_ALREADY_SUSPENDED";
    throw error;
  }

  const doctor = await DoctorModel.findOneAndUpdate(
    { _id: doctorId, status: { $ne: "suspended" } },
    { $set: { status: "suspended", suspendedAt: now, suspensionReason } },
    { returnDocument: "after", runValidators: true }
  );
  if (!doctor) {
    const error = new Error("Doctor is already suspended");
    error.code = "DOCTOR_ALREADY_SUSPENDED";
    throw error;
  }

  const futureAppointments = await AppointmentModel.find({
    doctorId,
    appointmentDateUtc: { $gt: now },
  }).populate({
    path: "patientProfileId",
    select: "email userId",
    populate: { path: "userId", select: "email" },
  });

  let notificationsSent = 0;
  for (const appointment of futureAppointments) {
    // The account email first, then the profile's email (walk-ins have no account).
    const profile = appointment.patientProfileId;
    const to = profile?.userId?.email || profile?.email;
    if (!to) continue;
    await notifications.sendDoctorSuspension({
      to,
      recipientUserId: profile.userId?._id || null,
      appointmentId: appointment._id,
      doctorName: doctor.fullName,
      appointmentDate: appointment.appointmentDateUtc,
    });
    notificationsSent += 1;
  }

  // The free-text reason may name people, so only its presence is recorded.
  await auditDoctor(actorId, "doctor.suspend", doctor._id, {
    hasReason: Boolean(suspensionReason),
    preservedAppointments: futureAppointments.length,
    notificationsSent,
  });
  return { doctor, preservedAppointments: futureAppointments.length, notificationsSent };
};

const reactivateDoctor = async (doctorId, { DoctorModel = Doctor, actorId = null } = {}) => {
  const doctor = await DoctorModel.findByIdAndUpdate(
    doctorId,
    { $set: { status: "active" }, $unset: { suspendedAt: 1, suspensionReason: 1 } },
    { returnDocument: "after", runValidators: true }
  );
  if (!doctor) throw doctorNotFound();
  await auditDoctor(actorId, "doctor.reactivate", doctor._id);
  return doctor;
};

const deleteDoctor = async (
  doctorId,
  { DoctorModel = Doctor, AppointmentModel = Appointment, actorId = null } = {}
) => {
  const doctor = await DoctorModel.findById(doctorId);
  if (!doctor) throw doctorNotFound();
  if (await AppointmentModel.exists({ doctorId })) {
    const error = new Error("Doctor has appointment history");
    error.code = "DOCTOR_HAS_HISTORY";
    throw error;
  }
  await DoctorModel.deleteOne({ _id: doctorId });
  await auditDoctor(actorId, "doctor.delete", doctor._id);
  return doctor;
};

const PUBLIC_PAGE_LIMIT_DEFAULT = 10;
const PUBLIC_PAGE_LIMIT_MAX = 50;

/**
 * Safe public projection: an allowlist. Contacts, suspension details and any
 * internal field never leave the server through a public endpoint.
 */
const toPublicDoctor = (doctor, specialty) => ({
  id: String(doctor._id),
  fullName: doctor.fullName,
  specialty: specialty
    ? { id: String(specialty._id), name: specialty.name }
    : null,
  bio: doctor.bio || "",
  profilePhoto: { url: doctor.profilePhoto?.url || "" },
  status: doctor.status,
});

const invalidRequest = (message) => {
  const error = new Error(message);
  error.code = "VALIDATION_ERROR";
  return error;
};

const parsePositiveInt = (value, fallback) => {
  if (value === undefined || value === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const activeSpecialtiesById = async (filter = {}) => {
  const specialties = await Specialty.find({ ...filter, active: { $ne: false } })
    .select("_id name")
    .lean();
  return new Map(specialties.map((specialty) => [String(specialty._id), specialty]));
};

// Active doctors of active specialties only, optionally filtered by specialty.
const listPublicDoctors = async ({ specialtyId, page, limit } = {}) => {
  const specialtyFilter = {};
  if (specialtyId !== undefined && specialtyId !== "") {
    if (typeof specialtyId !== "string" || !mongoose.Types.ObjectId.isValid(specialtyId)) {
      throw invalidRequest("Invalid specialtyId");
    }
    specialtyFilter._id = specialtyId;
  }

  const currentPage = parsePositiveInt(page, 1);
  const pageLimit = Math.min(
    parsePositiveInt(limit, PUBLIC_PAGE_LIMIT_DEFAULT),
    PUBLIC_PAGE_LIMIT_MAX
  );

  const specialties = await activeSpecialtiesById(specialtyFilter);
  const filter = {
    status: "active",
    specialtyId: { $in: [...specialties.keys()] },
  };

  const [doctors, total] = await Promise.all([
    Doctor.find(filter)
      .select("fullName specialtyId bio profilePhoto status")
      .sort({ fullName: 1, _id: 1 })
      .skip((currentPage - 1) * pageLimit)
      .limit(pageLimit)
      .lean(),
    Doctor.countDocuments(filter),
  ]);

  return {
    doctors: doctors.map((doctor) =>
      toPublicDoctor(doctor, specialties.get(String(doctor.specialtyId)))
    ),
    pagination: {
      page: currentPage,
      limit: pageLimit,
      total,
      pages: Math.ceil(total / pageLimit),
      hasNextPage: currentPage * pageLimit < total,
      hasPreviousPage: currentPage > 1,
    },
  };
};

// A suspended doctor, or one whose specialty is inactive, is not public.
const getPublicDoctor = async (doctorId) => {
  const doctor = await Doctor.findOne({ _id: doctorId, status: "active" })
    .select("fullName specialtyId bio profilePhoto status")
    .lean();
  if (!doctor) throw doctorNotFound();
  const specialties = await activeSpecialtiesById({ _id: doctor.specialtyId });
  const specialty = specialties.get(String(doctor.specialtyId));
  if (!specialty) throw doctorNotFound();
  return toPublicDoctor(doctor, specialty);
};

module.exports = {
  auditDoctor,
  suspendDoctor,
  reactivateDoctor,
  deleteDoctor,
  toPublicDoctor,
  listPublicDoctors,
  getPublicDoctor,
};
