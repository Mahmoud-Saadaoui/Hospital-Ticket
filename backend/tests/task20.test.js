const mongoose = require("mongoose");
const PatientProfile = require("../models/PatientProfile");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const Appointment = require("../models/Appointment");
const {
  getDoctorPatients,
} = require("../services/doctorPatientService");

describe("TASK-20 derived doctor patients", () => {
  let doctor;
  let specialty;
  let assignedStaff;
  let otherStaff;

  beforeEach(async () => {
    specialty = await Specialty.create({
      key: "general",
      name: { fr: "Général", en: "General", ar: "عام" },
    });
    doctor = await Doctor.create({
      fullName: "Directory entry",
      specialtyId: specialty._id,
      specialty: specialty.name.en,
      email: `doctor-${new mongoose.Types.ObjectId()}@example.com`,
      phone: `+216${String(Date.now()).slice(-8)}`,
    });
    assignedStaff = {
      roles: ["staff"],
      specialtyIds: [specialty._id],
    };
    otherStaff = {
      roles: ["staff"],
      specialtyIds: [new mongoose.Types.ObjectId()],
    };
    await ClinicConfig.create({ specialtyMode: "multi" });
  });

  it("derives unique patients from appointments and excludes cancelled appointments", async () => {
    const first = await PatientProfile.create({ firstName: "First", lastName: "Patient" });
    const second = await PatientProfile.create({ firstName: "Second", lastName: "Patient" });
    const appointment = (patientProfileId, day, status = "booked") => ({
      barcodeToken: `T20-${new mongoose.Types.ObjectId()}`,
      doctorId: doctor._id,
      patientProfileId,
      appointmentDateUtc: new Date(`2099-01-0${day}T08:00:00.000Z`),
      status,
    });
    await Appointment.create([
      appointment(first._id, 2),
      appointment(first._id, 3),
      appointment(second._id, 4, "cancelled"),
    ]);

    const patients = await getDoctorPatients(doctor._id, {
      actor: { roles: ["admin"] },
    });
    expect(patients.map(({ _id }) => String(_id))).toEqual([String(first._id)]);
    expect(patients[0].name).toBe("First Patient");
    expect((await Doctor.findById(doctor._id).lean()).patients).toBeUndefined();
  });

  it("allows assigned staff and rejects staff outside the doctor's specialty", async () => {
    await expect(getDoctorPatients(doctor._id, { actor: assignedStaff }))
      .resolves.toHaveLength(0);
    await expect(getDoctorPatients(doctor._id, { actor: otherStaff }))
      .rejects.toMatchObject({ code: "SPECIALTY_OUT_OF_SCOPE" });
  });
});
