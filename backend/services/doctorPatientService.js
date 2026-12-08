const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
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

  const profileIds = await Appointment.distinct("patientProfileId", {
    doctorId,
    status: { $ne: "cancelled" },
  });
  const profiles = profileIds.length
    ? await PatientProfile.find({ _id: { $in: profileIds } })
        .select("firstName lastName email phone profilePhoto")
        .lean()
    : [];
  return profiles
    .map((profile) => ({
      _id: profile._id,
      name: `${profile.firstName} ${profile.lastName || ""}`.trim(),
      email: profile.email,
      phone: profile.phone,
      profilePhoto: profile.profilePhoto,
    }))
    .sort((first, second) => first.name.localeCompare(second.name));
};

module.exports = { getDoctorPatients };
