const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const { completeAppointment } = require("../services/completionService");
const { complete } = require("../controller/completionController");
const appointmentRoutes = require("../routes/appointmentRoutes");

// T33: booking needs a free slot, so the doctor works 08:00-16:00 every day.
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "08:00", end: "16:00" }));

const uid = () => new mongoose.Types.ObjectId().toString();
// Africa/Tunis is UTC+1: 08:00Z is 09:00 local, a valid slot.
const VISIT = new Date("2099-01-02T08:00:00.000Z");
const FOLLOW_UP_DATE = "2099-01-03T08:00:00.000Z";

const fakeRes = () => {
  const res = {};
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    res.statusCode = res.statusCode || 200;
    return res;
  };
  return res;
};

const stubNotifications = () => {
  const sent = [];
  return {
    sent,
    service: {
      sendAppointmentConfirmation: async (payload) => {
        sent.push(payload);
        return { status: "sent" };
      },
    },
  };
};

describe("T05 completion and follow-up", () => {
  let patient;
  let profile;
  let doctor;
  let specialty;
  let otherSpecialty;
  let otherDoctor;
  let staff;
  let outOfScopeStaff;
  let admin;

  beforeEach(async () => {
    await ClinicConfig.create({ specialtyMode: "multi" });
    specialty = await Specialty.create({
      key: `general-${uid()}`,
      name: { fr: "Général", en: "General", ar: "عام" },
    });
    otherSpecialty = await Specialty.create({
      key: `other-${uid()}`,
      name: { fr: "Autre", en: "Other", ar: "آخر" },
    });
    doctor = await Doctor.create({
      fullName: "Consulting doctor",
      weeklySchedule: ALL_WEEK,
      specialtyId: specialty._id,
      email: `doctor-${uid()}@example.com`,
      phone: `+2165${Math.floor(Math.random() * 1e7)}`,
    });
    otherDoctor = await Doctor.create({
      fullName: "Other doctor",
      weeklySchedule: ALL_WEEK,
      specialtyId: otherSpecialty._id,
      email: `other-${uid()}@example.com`,
      phone: `+2169${Math.floor(Math.random() * 1e7)}`,
    });
    const make = (name, roles, extra = {}) =>
      User.create({ name, email: `${name}-${uid()}@example.com`, password: "x", roles, ...extra });
    patient = await make("patient", ["patient"]);
    staff = await make("staff", ["staff"], { specialtyIds: [specialty._id] });
    outOfScopeStaff = await make("outstaff", ["staff"], { specialtyIds: [otherSpecialty._id] });
    admin = await make("admin", ["admin"]);
    profile = await PatientProfile.create({
      firstName: "Patient",
      userId: patient._id,
      email: `profile-${uid()}@example.com`,
      phone: "+21622123456",
    });
  });

  const createAppointment = (overrides = {}) => Appointment.create({
    barcodeToken: `Token-${uid()}`,
    doctorId: doctor._id,
    patientProfileId: profile._id,
    appointmentDateUtc: VISIT,
    specialtyId: specialty._id,
    status: "checked_in",
    ...overrides,
  });

  const callController = async (id, user, body = {}) => {
    const res = fakeRes();
    let forwarded = null;
    await complete(
      { params: { id: String(id) }, body, userId: user._id, roles: user.roles, user },
      res,
      (error) => { forwarded = error; }
    );
    if (forwarded) throw forwarded;
    return res;
  };

  it("completes atomically and creates a chained follow-up with a new barcode", async () => {
    const appointment = await createAppointment();
    const { sent, service } = stubNotifications();
    const result = await completeAppointment(appointment._id, {
      actorUserId: staff._id,
      actor: staff,
      followUp: { doctorId: doctor._id, date: FOLLOW_UP_DATE },
      notificationService: service,
    });

    expect(result.appointment.status).toBe("completed");
    expect(result.appointment.occupiesSlot).toBe(false);
    expect(result.followUp.followUpOf.toString()).toBe(appointment._id.toString());
    expect(result.followUp.barcodeToken).not.toBe(appointment.barcodeToken);
    expect(result.followUp.source).toBe("follow_up");
    await expect(AppointmentStatusAudit.findOne({
      appointmentId: appointment._id,
      toStatus: "completed",
    })).resolves.toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(patient.email);
  });

  it("books a same-day follow-up with the same doctor (T52)", async () => {
    const appointment = await createAppointment();
    const sameDay = "2099-01-02T09:00:00.000Z";
    const result = await completeAppointment(appointment._id, {
      actorUserId: staff._id,
      actor: staff,
      followUp: { doctorId: doctor._id, date: sameDay },
      notificationService: stubNotifications().service,
    });

    expect(result.appointment.status).toBe("completed");
    expect(result.followUp.appointmentDateUtc.toISOString()).toBe(sameDay);
    expect(result.followUp.clinicLocalDateKey).toBe(appointment.clinicLocalDateKey);
  });

  it("sends the follow-up email to the profile email when there is no user", async () => {
    const walkIn = await PatientProfile.create({
      firstName: "Walk",
      lastName: "In",
      email: `walkin-${uid()}@example.com`,
      phone: "+21622999888",
    });
    const appointment = await createAppointment({ patient: null, patientProfileId: walkIn._id });
    const { sent, service } = stubNotifications();
    await completeAppointment(appointment._id, {
      actorUserId: admin._id,
      actor: admin,
      followUp: { doctorId: doctor._id, date: FOLLOW_UP_DATE },
      notificationService: service,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(walkIn.email);
    expect(sent[0].recipientUserId).toBeNull();
  });

  it("rejects a follow-up doctor outside staff scope and preserves the visit", async () => {
    const appointment = await createAppointment();
    await expect(completeAppointment(appointment._id, {
      actorUserId: staff._id,
      actor: staff,
      followUp: { doctorId: otherDoctor._id, date: FOLLOW_UP_DATE },
    })).rejects.toMatchObject({ code: "DOCTOR_OUT_OF_SCOPE" });
    await expect(Appointment.findById(appointment._id)).resolves.toMatchObject({
      status: "checked_in",
    });
  });

  it("admin completes without a follow-up through the controller", async () => {
    const appointment = await createAppointment();
    const res = await callController(appointment._id, admin);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.appointment.status).toBe("completed");
    expect(res.body.data.followUp).toBeNull();
  });

  it("staff out of scope for the appointment get WRONG_DEPARTMENT", async () => {
    const appointment = await createAppointment();
    const res = await callController(appointment._id, outOfScopeStaff);
    expect(res.statusCode).toBe(403);
    expect(res.body.data.code).toBe("WRONG_DEPARTMENT");
    await expect(Appointment.findById(appointment._id)).resolves.toMatchObject({
      status: "checked_in",
    });
  });

  it("rejects a follow-up date in the past", async () => {
    const appointment = await createAppointment();
    const res = await callController(appointment._id, staff, {
      followUp: { doctorId: String(doctor._id), date: "2020-01-02T08:00:00.000Z" },
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.data.code).toBe("APPOINTMENT_DATE_IN_PAST");
    await expect(Appointment.findById(appointment._id)).resolves.toMatchObject({
      status: "checked_in",
    });
  });

  it("a taken follow-up slot returns SLOT_NOT_AVAILABLE and keeps the visit checked_in (T33)", async () => {
    const appointment = await createAppointment();
    const otherPatient = await PatientProfile.create({ firstName: "Other", phone: "+21622000111" });
    await createAppointment({
      patientProfileId: otherPatient._id,
      appointmentDateUtc: new Date(FOLLOW_UP_DATE),
      status: "booked",
    });
    const res = await callController(appointment._id, staff, {
      followUp: { doctorId: String(doctor._id), date: FOLLOW_UP_DATE },
    });
    expect(res.statusCode).toBe(409);
    expect(res.body.data.code).toBe("SLOT_NOT_AVAILABLE");
    await expect(Appointment.findById(appointment._id)).resolves.toMatchObject({
      status: "checked_in",
    });
    await expect(Appointment.countDocuments({ followUpOf: appointment._id })).resolves.toBe(0);
  });

  it("only a checked-in appointment can be completed", async () => {
    const appointment = await createAppointment({ status: "booked" });
    const res = await callController(appointment._id, admin);
    expect(res.statusCode).toBe(409);
    expect(res.body.data.code).toBe("COMPLETION_NOT_ALLOWED");
  });

  it("POST /:id/complete is registered and refuses patients", async () => {
    const layer = appointmentRoutes.stack.find(
      (entry) => entry.route?.path === "/:id/complete" && entry.route.methods.post
    );
    expect(layer).toBeTruthy();
    const roleGuard = layer.route.stack[1].handle;
    const res = fakeRes();
    let passed = false;
    await roleGuard({ user: patient, roles: ["patient"] }, res, () => { passed = true; });
    expect(passed).toBe(false);
    expect(res.statusCode).toBe(403);
  });
});
