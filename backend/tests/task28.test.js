const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const {
  resolveScannedAppointment,
  checkInAppointment,
} = require("../services/scanService");

describe("TASK-28 scan and check-in", () => {
  let doctor;
  let patient;
  let profile;
  let specialty;
  const now = new Date("2026-01-02T09:00:00.000Z");
  const appointmentDate = new Date("2026-01-02T08:00:00.000Z");

  beforeEach(async () => {
    specialty = await Specialty.create({
      key: "general",
      name: { fr: "Général", en: "General", ar: "عام" },
    });
    doctor = await Doctor.create({
      fullName: "Directory doctor",
      specialtyId: specialty._id,
      specialty: specialty.name.en,
      email: `doctor-${new mongoose.Types.ObjectId()}@example.com`,
      phone: `+216${String(Date.now()).slice(-8)}`,
    });
    patient = await User.create({
      name: "Patient Name",
      email: `patient-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21622123456",
      password: "hashed",
    });
    profile = await PatientProfile.create({
      firstName: "Patient",
      lastName: "Name",
      userId: patient._id,
      phone: patient.phone,
      email: patient.email,
    });
    await ClinicConfig.create({ specialtyMode: "multi" });
  });

  const createAppointment = async (barcodeToken = "ScanToken123456") =>
    Appointment.create({
      barcodeToken,
      doctorId: doctor._id,
      patientProfileId: profile._id,
      appointmentDateUtc: appointmentDate,
      clinicLocalDateKey: "2026-01-02",
      specialtyId: specialty._id,
      status: "booked",
      occupiesSlot: true,
    });

  it("returns a least-privilege projection and masks the phone", async () => {
    const appointment = await createAppointment();
    const result = await resolveScannedAppointment("ScanToken123456", {
      actor: { roles: ["staff"], specialtyIds: [specialty._id] },
    });
    expect(result).toMatchObject({
      appointmentId: appointment._id,
      patient: { name: "Patient Name", phone: "***456" },
      doctor: { name: "Directory doctor" },
      status: "booked",
    });
    expect(result.patient.email).toBeUndefined();
  });

  it("masks out-of-scope scans without patient identity", async () => {
    await createAppointment();
    await expect(resolveScannedAppointment("ScanToken123456", {
      actor: { roles: ["staff"], specialtyIds: [new mongoose.Types.ObjectId()] },
    })).rejects.toMatchObject({
      code: "WRONG_DEPARTMENT",
      doctor: expect.objectContaining({ name: "Directory doctor" }),
    });
  });

  it("resolves by token only: a legacy HOSP- code is not found", async () => {
    await createAppointment();
    await expect(resolveScannedAppointment("HOSP-LEGACY-123", {
      actor: { roles: ["admin"] },
    })).rejects.toMatchObject({ code: "APPOINTMENT_NOT_FOUND" });
  });

  it("supports concurrent idempotent check-in", async () => {
    const appointment = await createAppointment();
    const actor = new mongoose.Types.ObjectId();
    const results = await Promise.all([
      checkInAppointment(appointment._id, {
        barcode: "ScanToken123456",
        actorUserId: actor,
        actor: { roles: ["staff"], specialtyIds: [specialty._id] },
        now,
      }),
      checkInAppointment(appointment._id, {
        barcode: "ScanToken123456",
        actorUserId: actor,
        actor: { roles: ["staff"], specialtyIds: [specialty._id] },
        now,
      }),
    ]);
    expect(results.every(({ status }) => status === "checked_in")).toBe(true);
    expect(await AppointmentStatusAudit.countDocuments({
      appointmentId: appointment._id,
      toStatus: "checked_in",
    })).toBe(1);
  });
});
