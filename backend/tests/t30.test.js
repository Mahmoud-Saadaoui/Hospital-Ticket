const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Specialty = require("../models/Specialty");
const Doctor = require("../models/Doctor");
const DoctorAbsence = require("../models/DoctorAbsence");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const AdminAuditLog = require("../models/AdminAuditLog");
const { createApp } = require("../app");
const { invalidateClinicConfigCache } = require("../services/clinicConfigService");

const SECRET = "x".repeat(40);
const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

const createUser = async (roles) =>
  User.create({
    name: "User",
    username: `u-${uid()}`,
    password: await bcrypt.hash("Correct-Horse-9", 4),
    roles,
    ...(roles.includes("patient") ? { email: `p-${uid()}@example.com` } : {}),
  });

const createDoctor = () =>
  Doctor.create({ fullName: "Dr Test", specialtyId: new mongoose.Types.ObjectId() });

const as = (user) => {
  const app = createApp();
  const auth = (req) =>
    user
      ? req.set(
          "Authorization",
          `Bearer ${jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET)}`
        )
      : req;
  return {
    get: (url) => auth(request(app).get(url)),
    put: (url, body) => auth(request(app).put(url)).send(body),
    post: (url, body) => auth(request(app).post(url)).send(body),
    del: (url) => auth(request(app).delete(url)),
  };
};

// Clinic timezone defaults to Africa/Tunis (UTC+1, no DST); default clinic
// hours are 08:00-16:00 every day. 2030-01-07 is a Monday (weekday 1).
const book = (doctorId, isoUtc, extra = {}) =>
  Appointment.create({
    barcodeToken: `t30-${uid()}`,
    doctorId,
    patientProfileId: new mongoose.Types.ObjectId(),
    appointmentDateUtc: new Date(isoUtc),
    ...extra,
  });

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

beforeEach(() => invalidateClinicConfigCache());

describe("T30 access", () => {
  it("is admin-only", async () => {
    const doctor = await createDoctor();
    const absence = await DoctorAbsence.create({
      doctorId: doctor._id,
      startDate: "2030-01-01",
      endDate: "2030-01-02",
    });
    const staff = as(await createUser(["staff"]));
    const patient = as(await createUser(["patient"]));
    const body = { weeklySchedule: [{ weekday: 1, start: "08:00", end: "12:00" }] };
    for (const client of [staff, patient, as(null)]) {
      const expected = client === staff || client === patient ? 403 : 401;
      expect((await client.get(`/doctor/${doctor._id}/schedule`)).status).toBe(expected);
      expect((await client.put(`/doctor/${doctor._id}/schedule`, body)).status).toBe(expected);
      expect((await client.get(`/doctor/${doctor._id}/absences`)).status).toBe(expected);
      expect(
        (await client.post(`/doctor/${doctor._id}/absences`, {
          startDate: "2030-02-01",
          endDate: "2030-02-01",
        })).status
      ).toBe(expected);
      expect(
        (await client.del(`/doctor/${doctor._id}/absences/${absence._id}`)).status
      ).toBe(expected);
    }
    const stored = await Doctor.findById(doctor._id).lean();
    expect(stored.weeklySchedule).toEqual([]);
    expect(await DoctorAbsence.countDocuments()).toBe(1);
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  it("returns 404 for an unknown doctor and 400 for a bad id", async () => {
    const admin = as(await createUser(["admin"]));
    const missing = new mongoose.Types.ObjectId();
    const res = await admin.put(`/doctor/${missing}/schedule`, { weeklySchedule: [] });
    expect(res.status).toBe(404);
    expect(res.body.data.code).toBe("DOCTOR_NOT_FOUND");
    expect((await admin.get(`/doctor/${missing}/absences`)).body.data.code).toBe("DOCTOR_NOT_FOUND");
    expect(
      (await admin.post(`/doctor/${missing}/absences`, {
        startDate: "2030-01-01",
        endDate: "2030-01-01",
      })).status
    ).toBe(404);
    expect((await admin.get("/doctor/nope/schedule")).body.data.code).toBe("INVALID_ID");
  });
});

describe("T30 weekly schedule", () => {
  it("starts empty with the clinic slot duration", async () => {
    const admin = as(await createUser(["admin"]));
    const doctor = await createDoctor();
    const res = await admin.get(`/doctor/${doctor._id}/schedule`);
    expect(res.status).toBe(200);
    expect(res.body.data.schedule).toEqual({ weeklySchedule: [], slotDurationMinutes: null });
  });

  it("saves several intervals per day, sorted, and audits once", async () => {
    const adminUser = await createUser(["admin"]);
    const admin = as(adminUser);
    const doctor = await createDoctor();
    const weeklySchedule = [
      { weekday: 1, start: "13:00", end: "16:00" },
      { weekday: 1, start: "08:00", end: "13:00" },
      { weekday: 3, start: "09:30", end: "11:00" },
    ];
    const res = await admin.put(`/doctor/${doctor._id}/schedule`, {
      weeklySchedule,
      slotDurationMinutes: 20,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.schedule).toEqual({
      weeklySchedule: [weeklySchedule[1], weeklySchedule[0], weeklySchedule[2]],
      slotDurationMinutes: 20,
    });
    expect(res.body.data.conflicts).toEqual([]);

    const stored = await Doctor.findById(doctor._id).lean();
    expect(stored.slotDurationMinutes).toBe(20);
    expect(stored.weeklySchedule).toHaveLength(3);

    const audit = await AdminAuditLog.find({ action: "doctor.schedule_update" }).lean();
    expect(audit).toHaveLength(1);
    expect(String(audit[0].actorUserId)).toBe(String(adminUser._id));
    expect(String(audit[0].targetId)).toBe(String(doctor._id));
    expect(audit[0].meta.fields).toEqual(["weeklySchedule", "slotDurationMinutes"]);

    // Same body again: nothing changes, nothing audited.
    await admin.put(`/doctor/${doctor._id}/schedule`, { weeklySchedule, slotDurationMinutes: 20 });
    expect(await AdminAuditLog.countDocuments({ action: "doctor.schedule_update" })).toBe(1);

    // null resets the override to the clinic default.
    const reset = await admin.put(`/doctor/${doctor._id}/schedule`, {
      weeklySchedule,
      slotDurationMinutes: null,
    });
    expect(reset.body.data.schedule.slotDurationMinutes).toBeNull();
  });

  it("refuses malformed bodies", async () => {
    const admin = as(await createUser(["admin"]));
    const doctor = await createDoctor();
    const bad = [
      {},
      { weeklySchedule: "x" },
      { weeklySchedule: [{ weekday: 7, start: "08:00", end: "09:00" }] },
      { weeklySchedule: [{ weekday: 1, start: "8:00", end: "09:00" }] },
      { weeklySchedule: [{ weekday: 1, start: "10:00", end: "10:00" }] },
      { weeklySchedule: [{ weekday: 1, start: "08:00", end: "09:00", note: "x" }] },
      { weeklySchedule: [], slotDurationMinutes: 25 },
      { weeklySchedule: [], extra: true },
    ];
    for (const body of bad) {
      const res = await admin.put(`/doctor/${doctor._id}/schedule`, body);
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe("VALIDATION_ERROR");
    }
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  it("refuses intervals outside the clinic hours", async () => {
    const admin = as(await createUser(["admin"]));
    const doctor = await createDoctor();
    await ClinicConfig.create({
      singletonKey: "default",
      weeklyHours: [0, 1, 2, 3, 4, 5, 6].map((weekday) =>
        weekday === 0
          ? { weekday, closed: true, open: null, close: null }
          : { weekday, closed: false, open: "09:00", close: "17:00" }
      ),
    });
    invalidateClinicConfigCache();
    for (const interval of [
      { weekday: 1, start: "08:30", end: "12:00" },
      { weekday: 1, start: "15:00", end: "17:30" },
      { weekday: 0, start: "10:00", end: "11:00" },
    ]) {
      const res = await admin.put(`/doctor/${doctor._id}/schedule`, { weeklySchedule: [interval] });
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe("SCHEDULE_OUTSIDE_CLINIC_HOURS");
    }
    const ok = await admin.put(`/doctor/${doctor._id}/schedule`, {
      weeklySchedule: [{ weekday: 1, start: "09:00", end: "17:00" }],
    });
    expect(ok.status).toBe(200);
  });

  it("refuses overlapping intervals but allows touching ones", async () => {
    const admin = as(await createUser(["admin"]));
    const doctor = await createDoctor();
    const res = await admin.put(`/doctor/${doctor._id}/schedule`, {
      weeklySchedule: [
        { weekday: 2, start: "08:00", end: "11:00" },
        { weekday: 2, start: "10:30", end: "12:00" },
      ],
    });
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("SCHEDULE_OVERLAP");
    expect((await Doctor.findById(doctor._id).lean()).weeklySchedule).toEqual([]);

    const touching = await admin.put(`/doctor/${doctor._id}/schedule`, {
      weeklySchedule: [
        { weekday: 2, start: "08:00", end: "11:00" },
        { weekday: 2, start: "11:00", end: "12:00" },
        { weekday: 3, start: "10:30", end: "12:00" },
      ],
    });
    expect(touching.status).toBe(200);
  });

  it("returns this doctor's booked appointments outside the new schedule", async () => {
    const admin = as(await createUser(["admin"]));
    const doctor = await createDoctor();
    const other = await createDoctor();
    // Monday 2030-01-07, clinic time 09:00 and 14:00.
    const morning = await book(doctor._id, "2030-01-07T08:00:00Z");
    const afternoon = await book(doctor._id, "2030-01-07T13:00:00Z");
    await book(doctor._id, "2030-01-07T13:30:00Z", { status: "cancelled" });
    await book(other._id, "2030-01-07T13:00:00Z");

    const res = await admin.put(`/doctor/${doctor._id}/schedule`, {
      weeklySchedule: [{ weekday: 1, start: "08:00", end: "12:00" }],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.conflicts).toEqual([
      expect.objectContaining({
        appointmentId: String(afternoon._id),
        doctorId: String(doctor._id),
        clinicLocalDateKey: "2030-01-07",
        status: "booked",
        reason: "outside_schedule",
      }),
    ]);
    expect(Object.keys(res.body.data.conflicts[0]).sort()).toEqual(
      ["appointmentDateUtc", "appointmentId", "clinicLocalDateKey", "doctorId", "reason", "specialtyId", "status"]
    );
    // Nothing is moved or cancelled.
    expect((await Appointment.findById(morning._id)).status).toBe("booked");
    expect((await Appointment.findById(afternoon._id)).status).toBe("booked");
  });
});

describe("T30 absences", () => {
  it("creates, lists, and deletes absences with conflicts and audit", async () => {
    const adminUser = await createUser(["admin"]);
    const admin = as(adminUser);
    const doctor = await createDoctor();
    await Doctor.updateOne(
      { _id: doctor._id },
      { weeklySchedule: [1, 2, 3].map((weekday) => ({ weekday, start: "08:00", end: "16:00" })) }
    );
    const monday = await book(doctor._id, "2030-01-07T08:00:00Z");
    await book(doctor._id, "2030-01-09T08:00:00Z"); // Wednesday, outside the absence

    const created = await admin.post(`/doctor/${doctor._id}/absences`, {
      startDate: "2030-01-07",
      endDate: "2030-01-08",
      reason: "  Congrès  ",
    });
    expect(created.status).toBe(201);
    expect(created.body.data.absence).toEqual({
      id: expect.any(String),
      doctorId: String(doctor._id),
      startDate: "2030-01-07",
      endDate: "2030-01-08",
      reason: "Congrès",
    });
    expect(created.body.data.conflicts).toEqual([
      expect.objectContaining({ appointmentId: String(monday._id), reason: "absence" }),
    ]);

    // Single-day absence (start = end) is allowed.
    const single = await admin.post(`/doctor/${doctor._id}/absences`, {
      startDate: "2030-03-01",
      endDate: "2030-03-01",
    });
    expect(single.status).toBe(201);

    const all = await admin.get(`/doctor/${doctor._id}/absences`);
    expect(all.body.data.absences.map((a) => a.startDate)).toEqual(["2030-01-07", "2030-03-01"]);
    const ranged = await admin.get(`/doctor/${doctor._id}/absences?from=2030-01-08&to=2030-02-01`);
    expect(ranged.body.data.absences.map((a) => a.startDate)).toEqual(["2030-01-07"]);
    expect((await admin.get(`/doctor/${doctor._id}/absences?from=bad`)).status).toBe(400);

    const removed = await admin.del(`/doctor/${doctor._id}/absences/${created.body.data.absence.id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.conflicts).toEqual([]);
    const again = await admin.del(`/doctor/${doctor._id}/absences/${created.body.data.absence.id}`);
    expect(again.status).toBe(404);
    expect(again.body.data.code).toBe("ABSENCE_NOT_FOUND");

    const audit = await AdminAuditLog.find({ action: /^doctor\.absence_/ }).sort({ _id: 1 }).lean();
    expect(audit.map((entry) => entry.action)).toEqual([
      "doctor.absence_create",
      "doctor.absence_create",
      "doctor.absence_delete",
    ]);
    expect(audit.every((entry) => String(entry.actorUserId) === String(adminUser._id))).toBe(true);
  });

  it("refuses invalid ranges and another doctor's absence", async () => {
    const admin = as(await createUser(["admin"]));
    const doctor = await createDoctor();
    const other = await createDoctor();
    for (const body of [
      { startDate: "2030-01-09", endDate: "2030-01-08" },
      { startDate: "2030-02-30", endDate: "2030-03-01" },
      { startDate: "2030-01-01" },
      { startDate: "2030-01-01", endDate: "2030-01-01", reason: 5 },
      { startDate: "2030-01-01", endDate: "2030-01-01", reason: "x".repeat(121) },
      { startDate: "2030-01-01", endDate: "2030-01-01", doctorId: String(other._id) },
    ]) {
      const res = await admin.post(`/doctor/${doctor._id}/absences`, body);
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe("VALIDATION_ERROR");
    }
    expect(await DoctorAbsence.countDocuments()).toBe(0);

    const foreign = await DoctorAbsence.create({
      doctorId: other._id,
      startDate: "2030-01-01",
      endDate: "2030-01-01",
    });
    const res = await admin.del(`/doctor/${doctor._id}/absences/${foreign._id}`);
    expect(res.status).toBe(404);
    expect(res.body.data.code).toBe("ABSENCE_NOT_FOUND");
    expect(await DoctorAbsence.countDocuments()).toBe(1);
  });

  it("is not exposed by the public directory", async () => {
    const specialty = await Specialty.create({
      name: { fr: "Cardio", en: "Cardio", ar: "قلب" },
      key: `cardio-${uid()}`,
    });
    const doctor = await Doctor.create({
      fullName: "Dr Public",
      specialtyId: specialty._id,
      weeklySchedule: [{ weekday: 1, start: "08:00", end: "12:00" }],
      slotDurationMinutes: 15,
    });
    const res = await as(null).get(`/doctor/${doctor._id}`);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("weeklySchedule");
    expect(JSON.stringify(res.body)).not.toContain("slotDurationMinutes");
  });
});
