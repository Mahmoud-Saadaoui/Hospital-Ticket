const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const { bookAppointment } = require("../services/bookingService");
const { createAppointment } = require("../controller/appointmentController");

// T33: booking needs a free slot, so the doctor works 08:00-16:00 every day.
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "08:00", end: "16:00" }));

// Africa/Tunis is UTC+1: local slots 08:00..15:30 are 07:00Z..14:30Z.
const DAY = "2099-01-02";
const slot = (index) => {
  const minutes = 7 * 60 + index * 30;
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return new Date(`${DAY}T${hh}:${mm}:00.000Z`);
};

const fakeRes = () => {
  const res = {};
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

const uid = () => new mongoose.Types.ObjectId().toString();

describe("T02 booking for any patient profile", () => {
  let specialty;
  let otherSpecialty;
  let doctor;
  let otherDoctor;
  let staff;
  let admin;
  let patientUser;
  let sent;
  const notificationService = {
    sendAppointmentConfirmation: async (payload) => {
      sent.push(payload);
    },
  };

  const actorOf = (user) => ({ userId: user._id, roles: user.roles, user });

  const book = (actor, overrides = {}) =>
    bookAppointment({
      actor,
      doctorId: doctor._id.toString(),
      appointmentDate: slot(0).toISOString(),
      notificationService,
      ...overrides,
    });

  beforeAll(async () => {
    await Appointment.init();
  });

  beforeEach(async () => {
    sent = [];
    await ClinicConfig.create({ specialtyMode: "multi" });
    specialty = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });
    otherSpecialty = await Specialty.create({
      key: `derm-${uid()}`,
      name: { fr: "Dermatologie", en: "Dermatology", ar: "الأمراض الجلدية" },
    });
    doctor = await Doctor.create({
      fullName: "Dr In Scope",
      weeklySchedule: ALL_WEEK,
      specialtyId: specialty._id,
      email: `d-${uid()}@example.com`,
      phone: `+2165${Math.floor(Math.random() * 1e7)}`,
    });
    otherDoctor = await Doctor.create({
      fullName: "Dr Out Of Scope",
      weeklySchedule: ALL_WEEK,
      specialtyId: otherSpecialty._id,
      email: `d-${uid()}@example.com`,
      phone: `+2169${Math.floor(Math.random() * 1e7)}`,
    });
    staff = await User.create({
      name: "Staff",
      email: `s-${uid()}@example.com`,
      password: "x",
      roles: ["staff"],
      specialtyIds: [specialty._id],
    });
    admin = await User.create({
      name: "Admin",
      email: `a-${uid()}@example.com`,
      password: "x",
      roles: ["admin"],
    });
    patientUser = await User.create({
      name: "Online Patient",
      email: `p-${uid()}@example.com`,
      password: "x",
      roles: ["patient"],
      emailVerified: true,
      consent: { version: 1, acceptedAt: new Date() },
    });
  });

  it("staff books a walk-in profile without userId through the controller (201)", async () => {
    const profile = await PatientProfile.create({ firstName: "Walk", lastName: "In" });
    const req = {
      body: {
        doctorId: doctor._id.toString(),
        appointmentDate: slot(0).toISOString(),
        patientProfileId: profile._id.toString(),
      },
      userId: staff._id,
      roles: staff.roles,
      user: staff,
    };
    const res = fakeRes();
    await createAppointment(req, res);
    expect(res.statusCode).toBe(201);
    const appointment = res.body.data.appointment;
    expect(String(appointment.patientProfileId)).toBe(String(profile._id));
    expect(appointment.patient ?? null).toBeNull();
    expect(appointment.clinicLocalDateKey).toBe(DAY);
  });

  it("sends the ticket to the user email, else the profile email, else skips", async () => {
    const linked = await PatientProfile.create({
      firstName: "Linked",
      userId: patientUser._id,
      email: "profile-linked@example.com",
    });
    const emailOnly = await PatientProfile.create({
      firstName: "Email",
      email: "profile-only@example.com",
    });
    const noEmail = await PatientProfile.create({ firstName: "None" });

    await book(actorOf(admin), { patientProfileId: linked._id.toString(), appointmentDate: slot(0) });
    await book(actorOf(admin), { patientProfileId: emailOnly._id.toString(), appointmentDate: slot(1) });
    await book(actorOf(admin), { patientProfileId: noEmail._id.toString(), appointmentDate: slot(2) });

    expect(sent.map((m) => m.to)).toEqual([patientUser.email, "profile-only@example.com"]);
    expect(String(sent[0].recipientUserId)).toBe(String(patientUser._id));
    expect(sent[1].recipientUserId).toBeNull();
  });

  it("rejects a second occupying booking for the same profile, doctor and day", async () => {
    const profile = await PatientProfile.create({ firstName: "Dup" });
    await book(actorOf(staff), { patientProfileId: profile._id.toString(), appointmentDate: slot(0) });
    await expect(
      book(actorOf(staff), { patientProfileId: profile._id.toString(), appointmentDate: slot(3) })
    ).rejects.toMatchObject({ status: 400, code: "PATIENT_ALREADY_HAS_TICKET" });
  });

  it("allows rebooking the same day after the earlier appointment was cancelled", async () => {
    const profile = await PatientProfile.create({ firstName: "Again" });
    const first = await book(actorOf(staff), {
      patientProfileId: profile._id.toString(),
      appointmentDate: slot(0),
    });
    first.status = "cancelled";
    await first.save();
    const second = await book(actorOf(staff), {
      patientProfileId: profile._id.toString(),
      appointmentDate: slot(0),
    });
    expect(second.status).toBe("booked");
  });

  it("does not count cancelled or no-show appointments toward capacity", async () => {
    const filler = await PatientProfile.create({ firstName: "Filler" });
    const docs = [];
    for (let i = 0; i < 16; i += 1) {
      docs.push({
        barcodeToken: `T02C${i}${uid()}`,
        doctorId: doctor._id,
        patientProfileId: (await PatientProfile.create({ firstName: `P${i}` }))._id,
        appointmentDateUtc: slot(i),
        status: i % 2 ? "cancelled" : "no_show",
      });
    }
    await Appointment.create(docs);
    const appointment = await book(actorOf(staff), {
      patientProfileId: filler._id.toString(),
      appointmentDate: slot(5),
    });
    expect(appointment.status).toBe("booked");
  });

  it("has no daily cap: every free slot of the day can be booked (T33)", async () => {
    const docs = [];
    for (let i = 0; i < 15; i += 1) {
      docs.push({
        barcodeToken: `T02F${i}${uid()}`,
        doctorId: doctor._id,
        patientProfileId: (await PatientProfile.create({ firstName: `F${i}` }))._id,
        appointmentDateUtc: slot(i),
        status: i % 2 ? "checked_in" : "booked",
      });
    }
    await Appointment.create(docs);
    const profile = await PatientProfile.create({ firstName: "Last" });
    const appointment = await book(actorOf(staff), {
      patientProfileId: profile._id.toString(),
      appointmentDate: slot(15),
    });
    expect(appointment.status).toBe("booked");
    await expect(
      book(actorOf(staff), { patientProfileId: (await PatientProfile.create({ firstName: "X" }))._id.toString(), appointmentDate: slot(3) })
    ).rejects.toMatchObject({ status: 409, code: "SLOT_NOT_AVAILABLE" });
  });

  it("refuses patientProfileId from a patient", async () => {
    const other = await PatientProfile.create({ firstName: "Someone else" });
    await expect(
      book(actorOf(patientUser), { patientProfileId: other._id.toString() })
    ).rejects.toMatchObject({ status: 403, code: "PATIENT_PROFILE_NOT_ALLOWED" });
    expect(await Appointment.countDocuments()).toBe(0);
  });

  it("a patient books for their own profile", async () => {
    const appointment = await book(actorOf(patientUser));
    const profile = await PatientProfile.findOne({ userId: patientUser._id });
    expect(String(appointment.patientProfileId)).toBe(String(profile._id));
    expect(appointment.toObject()).not.toHaveProperty("patient");
    expect(sent[0].barcodeText).toBe(appointment.barcodeToken);
    expect(sent[0].to).toBe(patientUser.email);
  });

  it("staff cannot book a doctor outside their specialty scope", async () => {
    const profile = await PatientProfile.create({ firstName: "Scope" });
    await expect(
      book(actorOf(staff), {
        doctorId: otherDoctor._id.toString(),
        patientProfileId: profile._id.toString(),
      })
    ).rejects.toMatchObject({ status: 403, code: "DOCTOR_OUT_OF_SCOPE" });
  });

  it("admin can book any doctor", async () => {
    const profile = await PatientProfile.create({ firstName: "Any" });
    const appointment = await book(actorOf(admin), {
      doctorId: otherDoctor._id.toString(),
      patientProfileId: profile._id.toString(),
    });
    expect(String(appointment.doctorId)).toBe(String(otherDoctor._id));
  });

  it("staff without patientProfileId gets PATIENT_NOT_FOUND", async () => {
    await expect(book(actorOf(staff))).rejects.toMatchObject({
      status: 404,
      code: "PATIENT_NOT_FOUND",
    });
  });
});
