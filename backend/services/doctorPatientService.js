const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const User = require("../models/User");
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
  }).select("patient");
  const patientIds = [...new Set(
    appointments.map(({ patient }) => String(patient)).filter(Boolean)
  )];
  if (!patientIds.length) return [];

  return User.find({ _id: { $in: patientIds } })
    .select("name email phone profilePhoto")
    .sort({ name: 1 });
};

module.exports = { getDoctorPatients };
