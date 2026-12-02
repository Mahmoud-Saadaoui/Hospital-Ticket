const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const Appointment = require("../models/Appointment");
const User = require("../models/User");
const {
  suspendDoctor,
  reactivateDoctor,
  deleteDoctor,
} = require("../services/doctorService");
const { deleteSpecialty } = require("../services/specialtyService");

describe("TASK-14 specialty administration and doctor suspension", () => {
  let specialty;

  beforeEach(async () => {
    specialty = await Specialty.create({
      key: "general",
      name: { fr: "Général", en: "General", ar: "عام" },
    });
  });

  const doctorData = () => ({
    fullName: "Directory entry",
    specialtyId: specialty._id,
    specialty: specialty.name.en,
    email: `doctor-${new mongoose.Types.ObjectId()}@example.com`,
    phone: `+216${String(Date.now()).slice(-8)}`,
  });

  it("suspends and reactivates a doctor without changing future appointments", async () => {
    const doctor = await Doctor.create(doctorData());
    const patient = await User.create({
      name: "Patient",
      email: `patient-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21622123456",
      password: "hashed",
    });
    const appointment = await Appointment.create({
      barcode: `HOSP-${new mongoose.Types.ObjectId()}`,
      doctor: doctor._id,
      patient: patient._id,
      appointmentDate: new Date("2099-01-02T08:00:00.000Z"),
    });
    const sent = [];
    const result = await suspendDoctor(doctor._id, "Unavailable", {
      notificationService: {
        sendDoctorSuspension: async (payload) => sent.push(payload),
      },
    });

    expect(result.doctor.status).toBe("suspended");
    expect(result.notificationsSent).toBe(1);
    expect(sent[0].appointmentId.toString()).toBe(appointment._id.toString());
    await expect(Appointment.findById(appointment._id)).resolves.toMatchObject({
      appointmentDate: appointment.appointmentDate,
    });
    await expect(reactivateDoctor(doctor._id)).resolves.toMatchObject({
      status: "active",
    });
  });

  it("blocks deletion when appointment history exists", async () => {
    const doctor = await Doctor.create(doctorData());
    await Appointment.create({
      barcode: `HOSP-${new mongoose.Types.ObjectId()}`,
      doctor: doctor._id,
      patient: new mongoose.Types.ObjectId(),
      appointmentDate: new Date("2099-01-02T08:00:00.000Z"),
    });

    await expect(deleteDoctor(doctor._id)).rejects.toMatchObject({
      code: "DOCTOR_HAS_HISTORY",
    });
  });

  it("blocks deletion of a specialty referenced by a doctor", async () => {
    await Doctor.create(doctorData());
    await expect(deleteSpecialty(specialty._id)).rejects.toMatchObject({
      code: "SPECIALTY_IN_USE",
    });
  });
});
