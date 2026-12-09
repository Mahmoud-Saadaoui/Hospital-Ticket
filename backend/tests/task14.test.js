const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const Appointment = require("../models/Appointment");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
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
    const profile = await PatientProfile.create({ firstName: "Patient", userId: patient._id });
    const walkIn = await PatientProfile.create({
      firstName: "Walk",
      email: `walkin-${new mongoose.Types.ObjectId()}@example.com`,
    });
    const appointment = await Appointment.create({
      barcodeToken: `T14-${new mongoose.Types.ObjectId()}`,
      doctorId: doctor._id,
      patientProfileId: profile._id,
      appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
    });
    await Appointment.create({
      barcodeToken: `T14-${new mongoose.Types.ObjectId()}`,
      doctorId: doctor._id,
      patientProfileId: walkIn._id,
      appointmentDateUtc: new Date("2099-01-02T08:30:00.000Z"),
    });
    const sent = [];
    const result = await suspendDoctor(doctor._id, "Unavailable", {
      notificationService: {
        sendDoctorSuspension: async (payload) => sent.push(payload),
      },
    });

    expect(result.doctor.status).toBe("suspended");
    // The account email for a linked profile, the profile email for a walk-in.
    expect(result.notificationsSent).toBe(2);
    expect(sent.map((payload) => payload.to).sort()).toEqual(
      [patient.email, walkIn.email].sort()
    );
    expect(sent.find((payload) => payload.to === patient.email).appointmentId.toString())
      .toBe(appointment._id.toString());
    await expect(Appointment.findById(appointment._id)).resolves.toMatchObject({
      appointmentDateUtc: appointment.appointmentDateUtc,
      status: "booked",
    });
    await expect(reactivateDoctor(doctor._id)).resolves.toMatchObject({
      status: "active",
    });
  });

  it("blocks deletion when appointment history exists", async () => {
    const doctor = await Doctor.create(doctorData());
    await Appointment.create({
      barcodeToken: `T14-${new mongoose.Types.ObjectId()}`,
      doctorId: doctor._id,
      patientProfileId: new mongoose.Types.ObjectId(),
      appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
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
