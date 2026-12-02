const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const { notificationService } = require("./notifications/notificationService");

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
    { new: true, runValidators: true }
  );
  if (!doctor) {
    const error = new Error("Doctor is already suspended");
    error.code = "DOCTOR_ALREADY_SUSPENDED";
    throw error;
  }

  const futureAppointments = await AppointmentModel.find({
    doctor: doctorId,
    appointmentDate: { $gt: now },
  }).populate("patient", "email");

  let notificationsSent = 0;
  for (const appointment of futureAppointments) {
    if (!appointment.patient?.email) continue;
    await notifications.sendDoctorSuspension({
      to: appointment.patient.email,
      recipientUserId: appointment.patient._id,
      appointmentId: appointment._id,
      doctorName: doctor.fullName,
      appointmentDate: appointment.appointmentDate,
    });
    notificationsSent += 1;
  }

  return { doctor, preservedAppointments: futureAppointments.length, notificationsSent };
};

const reactivateDoctor = async (doctorId, { DoctorModel = Doctor } = {}) => {
  const doctor = await DoctorModel.findByIdAndUpdate(
    doctorId,
    { $set: { status: "active" }, $unset: { suspendedAt: 1, suspensionReason: 1 } },
    { new: true, runValidators: true }
  );
  if (!doctor) throw doctorNotFound();
  return doctor;
};

const deleteDoctor = async (doctorId, { DoctorModel = Doctor, AppointmentModel = Appointment } = {}) => {
  const doctor = await DoctorModel.findById(doctorId);
  if (!doctor) throw doctorNotFound();
  if (await AppointmentModel.exists({ doctor: doctorId })) {
    const error = new Error("Doctor has appointment history");
    error.code = "DOCTOR_HAS_HISTORY";
    throw error;
  }
  await DoctorModel.deleteOne({ _id: doctorId });
  return doctor;
};

module.exports = { suspendDoctor, reactivateDoctor, deleteDoctor };
