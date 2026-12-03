const mongoose = require("mongoose");
const User = require("../models/User");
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
      patients: [],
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
    const first = await User.create({
      name: "First patient",
      email: `first-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    const second = await User.create({
      name: "Second patient",
      email: `second-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    await Appointment.create([
      {
        barcode: `HOSP-${new mongoose.Types.ObjectId()}`,
        doctor: doctor._id,
        patient: first._id,
        appointmentDate: new Date("2099-01-02T08:00:00.000Z"),
      },
      {
        barcode: `HOSP-${new mongoose.Types.ObjectId()}`,
        doctor: doctor._id,
        patient: first._id,
        appointmentDate: new Date("2099-01-03T08:00:00.000Z"),
      },
      {
        barcode: `HOSP-${new mongoose.Types.ObjectId()}`,
        doctor: doctor._id,
        patient: second._id,
        appointmentDate: new Date("2099-01-04T08:00:00.000Z"),
      },
    ]);
    await Appointment.collection.updateOne(
      { patient: second._id },
      { $set: { status: "cancelled" } }
    );

    const patients = await getDoctorPatients(doctor._id, {
      actor: { roles: ["admin"] },
    });
    expect(patients.map(({ _id }) => String(_id))).toEqual([String(first._id)]);
    expect((await Doctor.findById(doctor._id)).patients).toHaveLength(0);
  });

  it("allows assigned staff and rejects staff outside the doctor's specialty", async () => {
    await expect(getDoctorPatients(doctor._id, { actor: assignedStaff }))
      .resolves.toHaveLength(0);
    await expect(getDoctorPatients(doctor._id, { actor: otherStaff }))
      .rejects.toMatchObject({ code: "SPECIALTY_OUT_OF_SCOPE" });
  });
});
