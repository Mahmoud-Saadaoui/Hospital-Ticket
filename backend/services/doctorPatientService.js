const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const { resolveUserScope } = require("./scopeService");

const getDoctorPatients = async (doctorId, { actor } = {}) => {
  const doctor = await Doctor.findById(doctorId).select("specialtyId");
  if (!doctor) {
    const error = new Error("Doctor not found");
    error.code = "DOCTOR_NOT_FOUND";
    throw error;
  }

  if (actor && actor.roles?.includes("staff")) {
    const scope = await resolveUserScope(actor);
    if (!scope.canAccessSpecialty(doctor.specialtyId)) {
      const error = new Error("Specialty is outside your scope");
      error.code = "SPECIALTY_OUT_OF_SCOPE";
      throw error;
    }
  }

  const appointments = await Appointment.find({
    doctor: doctorId,
    $or: [
      { status: { $exists: false } },
      { status: { $nin: ["cancelled"] } },
    ],
  }).select("patient patientProfileId");
  const profileIds = [...new Set(
    appointments
      .map(({ patientProfileId }) => patientProfileId)
      .filter(Boolean)
      .map(String)
  )];
  const legacyUserIds = [...new Set(
    appointments
      .map(({ patient }) => patient)
      .filter(Boolean)
      .map(String)
  )];
  const profiles = profileIds.length || legacyUserIds.length
    ? await PatientProfile.find({
        $or: [
          ...(profileIds.length ? [{ _id: { $in: profileIds } }] : []),
          ...(legacyUserIds.length ? [{ userId: { $in: legacyUserIds } }] : []),
        ],
      }).select("firstName lastName email phone profilePhoto userId")
    : [];
  const profileUserIds = new Set(profiles.map(({ userId }) => String(userId)));
  const fallbackUserIds = legacyUserIds.filter((id) => !profileUserIds.has(id));
  const fallbackUsers = fallbackUserIds.length
    ? await User.find({ _id: { $in: fallbackUserIds } })
        .select("name email phone profilePhoto")
    : [];
  return [
    ...profiles.map((profile) => ({
      _id: profile._id,
      name: `${profile.firstName} ${profile.lastName || ""}`.trim(),
      email: profile.email,
      phone: profile.phone,
      profilePhoto: profile.profilePhoto,
    })),
    ...fallbackUsers,
  ].sort((first, second) => first.name.localeCompare(second.name));
};

module.exports = { getDoctorPatients };
