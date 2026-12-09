const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const ClinicClosure = require("../models/ClinicClosure");
const AdminAuditLog = require("../models/AdminAuditLog");
const { createApp } = require("../app");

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

const week = (open = "08:00", close = "16:00") =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, open, close }));

// Clinic timezone defaults to Africa/Tunis (UTC+1, no DST).
// 2030-01-07 is a Monday (weekday 1).
const book = (isoUtc, extra = {}) =>
  Appointment.create({
    barcodeToken: `t28-${uid()}`,
    doctorId: new mongoose.Types.ObjectId(),
    patientProfileId: new mongoose.Types.ObjectId(),
    appointmentDateUtc: new Date(isoUtc),
    ...extra,
  });

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

describe("T28 access", () => {
  it("is admin-only", async () => {
    const staff = as(await createUser(["staff"]));
    const patient = as(await createUser(["patient"]));
    const closure = await ClinicClosure.create({ dateKey: "2031-01-01" });
    for (const client of [staff, patient]) {
      expect((await client.get("/clinic/hours")).status).toBe(403);
      expect((await client.put("/clinic/hours", { weeklyHours: week() })).status).toBe(403);
      expect((await client.get("/clinic/closures")).status).toBe(403);
      expect((await client.post("/clinic/closures", { dateKey: "2030-01-01" })).status).toBe(403);
      expect((await client.del(`/clinic/closures/${closure._id}`)).status).toBe(403);
    }
    expect((await as(null).put("/clinic/hours", { weeklyHours: week() })).status).toBe(401);
    expect((await ClinicClosure.find().lean()).map((c) => c.dateKey)).toEqual(["2031-01-01"]);
  });
});

describe("T28 weekly hours", () => {
  it("returns the defaults before any change", async () => {
    const admin = as(await createUser(["admin"]));
    const res = await admin.get("/clinic/hours");
    expect(res.status).toBe(200);
    expect(res.body.data.hours.defaultSlotDurationMinutes).toBe(30);
    expect(res.body.data.hours.weeklyHours).toHaveLength(7);
    expect(res.body.data.hours.weeklyHours[1]).toEqual({
      weekday: 1, closed: false, open: "08:00", close: "16:00",
    });
  });

  it.each([
    ["bad time format", { weeklyHours: week("8:00", "16:00") }],
    ["24:00 is not a time", { weeklyHours: week("08:00", "24:00") }],
    ["open equals close", { weeklyHours: week("10:00", "10:00") }],
    ["open after close", { weeklyHours: week("17:00", "09:00") }],
    ["duration not allowed", { weeklyHours: week(), defaultSlotDurationMinutes: 25 }],
    ["duration as string", { weeklyHours: week(), defaultSlotDurationMinutes: "30" }],
    ["missing a weekday", { weeklyHours: week().slice(0, 6) }],
    ["duplicate weekday", { weeklyHours: [...week().slice(0, 6), { weekday: 0, closed: true }] }],
    ["unknown field", { weeklyHours: week(), timezone: "UTC" }],
    ["no weeklyHours", { defaultSlotDurationMinutes: 30 }],
  ])("refuses %s", async (_label, body) => {
    const admin = as(await createUser(["admin"]));
    const res = await admin.put("/clinic/hours", body);
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
    expect(res.body.data.errors.length).toBeGreaterThan(0);
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  it("accepts every allowed duration", async () => {
    const admin = as(await createUser(["admin"]));
    for (const minutes of [10, 15, 20, 30, 45, 60]) {
      const res = await admin.put("/clinic/hours", { weeklyHours: week(), defaultSlotDurationMinutes: minutes });
      expect(res.status).toBe(200);
      expect(res.body.data.hours.defaultSlotDurationMinutes).toBe(minutes);
    }
  });

  it("saves the hours, audits the change, and skips the audit when nothing changes", async () => {
    const user = await createUser(["admin"]);
    const admin = as(user);
    const weeklyHours = week("09:00", "17:30").map((day) =>
      day.weekday === 0 ? { weekday: 0, closed: true } : day
    );
    const res = await admin.put("/clinic/hours", {
      weeklyHours: [...weeklyHours].reverse(),
      defaultSlotDurationMinutes: 20,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.conflicts).toEqual([]);
    expect(res.body.data.hours.weeklyHours[0]).toEqual({ weekday: 0, closed: true, open: null, close: null });
    expect(res.body.data.hours.weeklyHours[3]).toEqual({ weekday: 3, closed: false, open: "09:00", close: "17:30" });

    const config = await ClinicConfig.findOne().lean();
    expect(config.defaultSlotDurationMinutes).toBe(20);
    expect(config.weeklyHours[0].closed).toBe(true);

    const entries = await AdminAuditLog.find({ action: "clinic.hours_update" }).lean();
    expect(entries).toHaveLength(1);
    expect(String(entries[0].actorUserId)).toBe(String(user._id));
    expect(entries[0].meta.fields).toEqual(["weeklyHours", "defaultSlotDurationMinutes"]);

    await admin.put("/clinic/hours", { weeklyHours, defaultSlotDurationMinutes: 20 });
    expect(await AdminAuditLog.countDocuments({ action: "clinic.hours_update" })).toBe(1);
  });

  it("returns booked appointments now outside the hours as conflicts", async () => {
    const admin = as(await createUser(["admin"]));
    const late = await book("2030-01-07T14:30:00Z"); // Monday 15:30 local
    const early = await book("2030-01-08T07:00:00Z"); // Tuesday 08:00 local
    await book("2030-01-07T09:00:00Z"); // Monday 10:00 local: still fine
    await book("2030-01-07T14:00:00Z", { status: "cancelled" }); // does not hold the slot
    await book("2020-01-06T14:30:00Z"); // past

    const weeklyHours = week().map((day) => {
      if (day.weekday === 1) return { weekday: 1, open: "08:00", close: "15:30" };
      if (day.weekday === 2) return { weekday: 2, closed: true };
      return day;
    });
    const res = await admin.put("/clinic/hours", { weeklyHours });
    expect(res.status).toBe(200);
    expect(res.body.data.conflicts).toEqual([
      expect.objectContaining({ appointmentId: String(late._id), reason: "outside_hours", clinicLocalDateKey: "2030-01-07" }),
      expect.objectContaining({ appointmentId: String(early._id), reason: "closed_day", clinicLocalDateKey: "2030-01-08" }),
    ]);
    // IDs and times only: no patient data.
    expect(Object.keys(res.body.data.conflicts[0]).sort()).toEqual(
      ["appointmentDateUtc", "appointmentId", "clinicLocalDateKey", "doctorId", "reason", "specialtyId", "status"]
    );
    // Nothing is moved or cancelled.
    expect(await Appointment.countDocuments({ status: "booked" })).toBe(4);
  });

  it("counts the appointment's 30-minute length against the closing time", async () => {
    const admin = as(await createUser(["admin"]));
    await book("2030-01-07T14:30:00Z"); // Monday 15:30-16:00 local
    const weeklyHours = week().map((day) =>
      day.weekday === 1 ? { weekday: 1, open: "08:00", close: "15:45" } : day
    );
    const res = await admin.put("/clinic/hours", { weeklyHours });
    expect(res.body.data.conflicts).toHaveLength(1);
  });
});

describe("T28 closures", () => {
  it.each([
    ["no date", {}],
    ["impossible date", { dateKey: "2030-02-30" }],
    ["wrong format", { dateKey: "07/01/2030" }],
    ["ISO instant", { dateKey: "2030-01-07T00:00:00Z" }],
    ["label too long", { dateKey: "2030-01-07", label: "x".repeat(121) }],
    ["unknown field", { dateKey: "2030-01-07", doctorId: "x" }],
  ])("refuses %s", async (_label, body) => {
    const admin = as(await createUser(["admin"]));
    const res = await admin.post("/clinic/closures", body);
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
    expect(await ClinicClosure.countDocuments()).toBe(0);
  });

  it("creates, lists, refuses duplicates, deletes, and audits", async () => {
    const user = await createUser(["admin"]);
    const admin = as(user);
    const onClosure = await book("2030-01-07T09:00:00Z"); // Monday 10:00 local
    await book("2030-01-09T09:00:00Z");

    const created = await admin.post("/clinic/closures", { dateKey: "2030-01-07", label: "  Holiday " });
    expect(created.status).toBe(201);
    expect(created.body.data.closure).toEqual({ id: expect.any(String), dateKey: "2030-01-07", label: "Holiday" });
    expect(created.body.data.conflicts).toEqual([
      expect.objectContaining({ appointmentId: String(onClosure._id), reason: "closure" }),
    ]);

    const duplicate = await admin.post("/clinic/closures", { dateKey: "2030-01-07" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.data.code).toBe("CLOSURE_EXISTS");

    await admin.post("/clinic/closures", { dateKey: "2030-03-01" });
    await admin.post("/clinic/closures", { dateKey: "2029-12-25" });
    const all = await admin.get("/clinic/closures");
    expect(all.body.data.closures.map((c) => c.dateKey)).toEqual(["2029-12-25", "2030-01-07", "2030-03-01"]);
    const ranged = await admin.get("/clinic/closures?from=2030-01-01&to=2030-01-31");
    expect(ranged.body.data.closures.map((c) => c.dateKey)).toEqual(["2030-01-07"]);
    expect((await admin.get("/clinic/closures?from=2030-1-1")).status).toBe(400);

    const id = created.body.data.closure.id;
    const removed = await admin.del(`/clinic/closures/${id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.conflicts).toEqual([]);

    const again = await admin.del(`/clinic/closures/${id}`);
    expect(again.status).toBe(404);
    expect(again.body.data.code).toBe("CLOSURE_NOT_FOUND");
    expect((await admin.del("/clinic/closures/not-an-id")).status).toBe(404);

    const audit = await AdminAuditLog.find({ action: /^clinic\.closure_/ }).sort({ at: 1, _id: 1 }).lean();
    expect(audit.map((entry) => entry.action)).toEqual([
      "clinic.closure_create",
      "clinic.closure_create",
      "clinic.closure_create",
      "clinic.closure_delete",
    ]);
    expect(audit[0].meta).toEqual({ dateKey: "2030-01-07" });
    expect(audit[0].targetType).toBe("ClinicClosure");
    expect(String(audit[3].actorUserId)).toBe(String(user._id));
  });

  it("allows only one closure per date even under concurrent requests", async () => {
    const admin = as(await createUser(["admin"]));
    const results = await Promise.all(
      [1, 2, 3].map(() => admin.post("/clinic/closures", { dateKey: "2030-05-01" }))
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    for (const r of results.filter((r) => r.status !== 201)) {
      expect(r.status).toBe(409);
      expect(r.body.data.code).toBe("CLOSURE_EXISTS");
    }
    expect(await ClinicClosure.countDocuments({ dateKey: "2030-05-01" })).toBe(1);
  });
});
