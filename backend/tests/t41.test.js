const request = require("supertest");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const ClinicConfig = require("../models/ClinicConfig");
const ClinicClosure = require("../models/ClinicClosure");
const DoctorAbsence = require("../models/DoctorAbsence");
const NotificationDelivery = require("../models/NotificationDelivery");
const { createApp } = require("../app");
const { bulkCancelAppointments } = require("../services/appointmentService");
const { createNotificationService } = require("../services/notifications/notificationService");

const SECRET = "x".repeat(40);
const uid = () => new mongoose.Types.ObjectId().toString();
// Africa/Tunis is UTC+1. 2099-01-02 is a Friday (5), 2099-01-03 a Saturday (6).
const FRI = "2099-01-02";
const SAT = "2099-01-03";
const FRI_8 = new Date(`${FRI}T07:00:00.000Z`); // 08:00 local
const FRI_9 = new Date(`${FRI}T08:00:00.000Z`); // 09:00 local
const SAT_8 = new Date(`${SAT}T07:00:00.000Z`);

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

const as = (user) => {
  const app = createApp();
  const token = jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);
  const auth = (req) => req.set("Authorization", `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
  };
};

describe("T41 schedule-conflict resolution", () => {
  let cardio;
  let derma;
  let cardioDoctor;
  let dermaDoctor;
  let admin;
  let staff;
  let patient;
  let profile;
  let other;

  const book = (overrides = {}) =>
    Appointment.create({
      barcodeToken: `T41-${uid()}`,
      doctorId: cardioDoctor._id,
      specialtyId: cardio._id,
      patientProfileId: profile._id,
      appointmentDateUtc: FRI_8,
      ...overrides,
    });

  const conflictsOf = async (user, query = "") => {
    const res = await as(user).get(`/appointment/workspace?conflicts=true${query}`);
    expect(res.status).toBe(200);
    return res.body.data;
  };

  beforeEach(async () => {
    await ClinicConfig.create({ specialtyMode: "multi", defaultLanguage: "fr" });
    const specialty = (key) =>
      Specialty.create({ key: `${key}-${uid()}`, name: { fr: key, en: key, ar: key } });
    cardio = await specialty("cardio");
    derma = await specialty("derma");
    const workAll = [5, 6].map((weekday) => ({ weekday, start: "08:00", end: "12:00" }));
    const doctor = (fullName, specialtyId, weeklySchedule) =>
      Doctor.create({
        fullName,
        specialtyId,
        email: `${uid()}@example.com`,
        phone: `+2165${Math.floor(Math.random() * 1e7)}`,
        weeklySchedule,
      });
    cardioDoctor = await doctor("Dr Heart", cardio._id, workAll);
    dermaDoctor = await doctor("Dr Skin", derma._id, workAll);
    const make = (name, roles, extra = {}) =>
      User.create({
        name,
        username: roles.includes("patient") ? undefined : `${name}-${uid()}`.toLowerCase(),
        email: `${name}-${uid()}@example.com`,
        password: "x",
        roles,
        ...extra,
      });
    admin = await make("admin", ["admin"]);
    staff = await make("staff", ["staff"], { specialtyIds: [cardio._id] });
    patient = await make("patient", ["patient"]);
    profile = await PatientProfile.create({
      firstName: "Karim",
      lastName: "Ben",
      email: `karim-${uid()}@example.com`,
      phone: "+21698123456",
    });
    other = await PatientProfile.create({
      firstName: "Amal",
      lastName: "Sassi",
      email: `amal-${uid()}@example.com`,
    });
  });

  it("lists nothing while every appointment fits the rules", async () => {
    await book();
    const data = await conflictsOf(admin);
    expect(data.items).toEqual([]);
    expect(data.pagination.total).toBe(0);
  });

  it("lists the appointments an absence or a closure now blocks, with the reason", async () => {
    const absent = await book({ appointmentDateUtc: FRI_8 });
    const closed = await book({ appointmentDateUtc: SAT_8 });
    const skin = await book({
      doctorId: dermaDoctor._id,
      specialtyId: derma._id,
      appointmentDateUtc: FRI_9,
    });
    // A cancelled appointment holds no slot and is never a conflict.
    await book({ appointmentDateUtc: FRI_9, status: "cancelled" });

    await DoctorAbsence.create({ doctorId: cardioDoctor._id, startDate: FRI, endDate: FRI });
    await ClinicClosure.create({ dateKey: SAT });
    await Doctor.updateOne({ _id: dermaDoctor._id }, { weeklySchedule: [] });

    const data = await conflictsOf(admin);
    expect(data.items.map((item) => [String(item._id), item.conflictReason])).toEqual([
      [String(absent._id), "absence"],
      [String(skin._id), "outside_schedule"],
      [String(closed._id), "closure"],
    ]);
    expect(data.pagination.total).toBe(3);
    const first = data.items[0];
    expect(first.patient).toEqual({
      profileId: String(profile._id),
      name: "Karim Ben",
      phone: "********456",
    });
    expect(first.doctor.fullName).toBe("Dr Heart");
    expect(first).not.toHaveProperty("patient.email");

    const forDoctor = await conflictsOf(admin, `&doctorId=${dermaDoctor._id}`);
    expect(forDoctor.items.map((item) => String(item._id))).toEqual([String(skin._id)]);
  });

  it("a clinic reason wins over a doctor reason for the same appointment", async () => {
    const appointment = await book();
    await DoctorAbsence.create({ doctorId: cardioDoctor._id, startDate: FRI, endDate: FRI });
    await ClinicClosure.create({ dateKey: FRI });
    const data = await conflictsOf(admin);
    expect(data.items).toHaveLength(1);
    expect(String(data.items[0]._id)).toBe(String(appointment._id));
    expect(data.items[0].conflictReason).toBe("closure");
  });

  it("staff see only the conflicts of their specialties", async () => {
    const heart = await book();
    await book({ doctorId: dermaDoctor._id, specialtyId: derma._id });
    await ClinicClosure.create({ dateKey: FRI });

    const data = await conflictsOf(staff);
    expect(data.items.map((item) => String(item._id))).toEqual([String(heart._id)]);

    const res = await as(staff).get(`/appointment/workspace?conflicts=true&specialtyId=${derma._id}`);
    expect(res.status).toBe(403);
    expect(res.body.data.code).toBe("WRONG_DEPARTMENT");
  });

  it("refuses an invalid conflicts flag and patients", async () => {
    const bad = await as(admin).get("/appointment/workspace?conflicts=yes");
    expect(bad.status).toBe(400);
    expect(bad.body.data.code).toBe("VALIDATION_ERROR");
    const denied = await as(patient).get("/appointment/workspace?conflicts=true");
    expect(denied.status).toBe(403);
  });

  it("bulk cancel transitions each item atomically and reports failures per item", async () => {
    const a = await book({ appointmentDateUtc: FRI_8 });
    const b = await book({ appointmentDateUtc: FRI_9, patientProfileId: other._id });
    const done = await book({ appointmentDateUtc: SAT_8, status: "completed" });
    const missing = uid();
    await DoctorAbsence.create({ doctorId: cardioDoctor._id, startDate: FRI, endDate: SAT });

    const res = await as(admin).post("/appointment/bulk-cancel", {
      ids: [String(a._id), String(b._id), String(done._id), missing, "not-an-id"],
      reason: "Doctor on leave",
    });
    expect(res.status).toBe(200);
    expect(res.body.data.cancelled).toBe(2);
    expect(res.body.data.failed).toBe(3);
    const byId = Object.fromEntries(res.body.data.results.map((r) => [r.id, r]));
    expect(byId[String(a._id)]).toEqual({ id: String(a._id), ok: true });
    expect(byId[String(b._id)].ok).toBe(true);
    expect(byId[String(done._id)]).toMatchObject({ ok: false, code: "INVALID_STATUS_TRANSITION" });
    expect(byId[missing]).toMatchObject({ ok: false, code: "APPOINTMENT_NOT_FOUND" });
    expect(byId["not-an-id"]).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });

    for (const id of [a._id, b._id]) {
      const row = await Appointment.findById(id).lean();
      expect(row).toMatchObject({ status: "cancelled", occupiesSlot: false, cancelReason: "Doctor on leave" });
      expect(String(row.cancelledBy)).toBe(String(admin._id));
      expect(await AppointmentStatusAudit.countDocuments({ appointmentId: id, toStatus: "cancelled" })).toBe(1);
    }
    expect((await Appointment.findById(done._id).lean()).status).toBe("completed");

    const after = await conflictsOf(admin);
    expect(after.items).toEqual([]);
  });

  it("staff bulk cancel refuses items outside their specialties", async () => {
    const heart = await book();
    const skin = await book({ doctorId: dermaDoctor._id, specialtyId: derma._id });
    const res = await as(staff).post("/appointment/bulk-cancel", {
      ids: [String(heart._id), String(skin._id)],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.results).toEqual([
      { id: String(heart._id), ok: true },
      expect.objectContaining({ id: String(skin._id), ok: false, code: "WRONG_DEPARTMENT" }),
    ]);
    expect((await Appointment.findById(skin._id).lean()).status).toBe("booked");
  });

  it("validates the request and refuses patients", async () => {
    const empty = await as(admin).post("/appointment/bulk-cancel", { ids: [] });
    expect(empty.status).toBe(400);
    expect(empty.body.data.code).toBe("VALIDATION_ERROR");
    const tooMany = await as(admin).post("/appointment/bulk-cancel", {
      ids: Array.from({ length: 101 }, uid),
    });
    expect(tooMany.status).toBe(400);
    const notList = await as(admin).post("/appointment/bulk-cancel", { ids: "abc" });
    expect(notList.status).toBe(400);
    const denied = await as(patient).post("/appointment/bulk-cancel", { ids: [uid()] });
    expect(denied.status).toBe(403);
  });

  it("sends one schedule-conflict email per cancelled item (T38)", async () => {
    const sent = [];
    const service = createNotificationService({
      emailAdapter: {
        async send(message) {
          sent.push(message);
          return { providerMessageId: `m-${sent.length}` };
        },
      },
    });
    const a = await book({ appointmentDateUtc: FRI_8 });
    const b = await book({ appointmentDateUtc: FRI_9, patientProfileId: other._id });
    const result = await bulkCancelAppointments({
      ids: [String(a._id), String(b._id), String(a._id)],
      actor: { userId: admin._id, roles: admin.roles, user: admin },
      notifications: service,
    });
    expect(result).toMatchObject({ cancelled: 2, failed: 0 });
    expect(sent).toHaveLength(2);
    expect(sent.map((message) => message.to).sort()).toEqual([profile.email, other.email].sort());
    for (const message of sent) {
      expect(message.text).toContain("le médecin ou la clinique n'est pas disponible");
    }
    expect(
      await NotificationDelivery.countDocuments({ type: "appointment_cancelled", status: "sent" })
    ).toBe(2);
  });
});
