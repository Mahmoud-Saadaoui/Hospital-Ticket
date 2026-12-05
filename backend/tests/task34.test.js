const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const { completeAppointment } = require("../services/completionService");

describe("TASK-34 completion and follow-up", () => {
  let patient;
  let profile;
  let doctor;
  let specialty;
  let otherDoctor;

  beforeEach(async () => {
    specialty = await Specialty.create({
      key: "general",
      name: { fr: "Général", en: "General", ar: "عام" },
    });
    const otherSpecialty = await Specialty.create({
      key: "other",
      name: { fr: "Autre", en: "Other", ar: "آخر" },
    });
    doctor = await Doctor.create({
      fullName: "Consulting doctor",
      specialtyId: specialty._id,
      specialty: specialty.name.en,
      email: `doctor-${new mongoose.Types.ObjectId()}@example.com`,
      phone: `+216${String(Date.now()).slice(-8)}`,
    });
    otherDoctor = await Doctor.create({
      fullName: "Other doctor",
      specialtyId: otherSpecialty._id,
      specialty: otherSpecialty.name.en,
      email: `other-${new mongoose.Types.ObjectId()}@example.com`,
      phone: `+216${String(Date.now() + 1).slice(-8)}`,
    });
    patient = await User.create({
      name: "Patient",
      email: `patient-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21622123456",
      password: "hashed",
    });
    profile = await PatientProfile.create({
      firstName: "Patient",
      userId: patient._id,
      email: patient.email,
      phone: patient.phone,
    });
    await ClinicConfig.create({ specialtyMode: "multi" });
  });

  const createCheckedIn = () => Appointment.create({
    barcode: `Token-${new mongoose.Types.ObjectId()}`,
    barcodeToken: `Token-${new mongoose.Types.ObjectId()}`,
    doctor: doctor._id,
    doctorId: doctor._id,
    patient: patient._id,
    patientProfileId: profile._id,
    appointmentDate: new Date("2099-01-02T08:00:00.000Z"),
    appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
    clinicLocalDateKey: "2099-01-02",
    specialtyId: specialty._id,
    status: "checked_in",
    occupiesSlot: true,
  });

  it("completes atomically and creates a chained follow-up with a new barcode", async () => {
    const appointment = await createCheckedIn();
    const result = await completeAppointment(appointment._id, {
      actorUserId: new mongoose.Types.ObjectId(),
      actor: { roles: ["staff"], specialtyIds: [specialty._id] },
      followUp: {
        doctorId: doctor._id,
        date: "2099-01-03T08:00:00.000Z",
      },
      notificationService: { sendAppointmentConfirmation: async () => ({ status: "sent" }) },
    });

    expect(result.appointment.status).toBe("completed");
    expect(result.followUp.followUpOf.toString()).toBe(appointment._id.toString());
    expect(result.followUp.barcodeToken).not.toBe(appointment.barcodeToken);
    await expect(AppointmentStatusAudit.findOne({
      appointmentId: appointment._id,
      toStatus: "completed",
    })).resolves.toBeTruthy();
  });

  it("rejects a follow-up doctor outside staff scope and preserves the visit", async () => {
    const appointment = await createCheckedIn();
    await expect(completeAppointment(appointment._id, {
      actorUserId: new mongoose.Types.ObjectId(),
      actor: { roles: ["staff"], specialtyIds: [specialty._id] },
      followUp: {
        doctorId: otherDoctor._id,
        date: "2099-01-03T08:00:00.000Z",
      },
    })).rejects.toMatchObject({ code: "DOCTOR_OUT_OF_SCOPE" });
    await expect(Appointment.findById(appointment._id)).resolves.toMatchObject({
      status: "checked_in",
    });
  });
});
