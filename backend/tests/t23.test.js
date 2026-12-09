const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const AdminAuditLog = require("../models/AdminAuditLog");
const { createApp } = require("../app");
const { recordAdminAction, sanitizeMeta } = require("../services/auditService");

const PASSWORD = "Correct-Horse-9";
const NEW_PASSWORD = "Battery-Staple-42";
const SECRET = "x".repeat(40);

const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

const createUser = async (roles, extra = {}) =>
  User.create({
    name: "User",
    username: `u-${uid()}`,
    password: await bcrypt.hash(PASSWORD, 4),
    roles,
    ...extra,
  });

const as = (user) => {
  const app = createApp();
  const token = jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);
  const auth = (req) => req.set("Authorization", `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
    patch: (url, body) => auth(request(app).patch(url)).send(body),
    put: (url, body) => auth(request(app).put(url)).send(body),
    delete: (url) => auth(request(app).delete(url)),
  };
};

const createSpecialty = (key) =>
  Specialty.create({ key, name: { fr: key, en: key, ar: key }, active: true });

// Every entry must be free of secrets and contact values, whatever the action.
const assertNoSecrets = (entries, secrets) => {
  const text = JSON.stringify(entries);
  for (const value of secrets) expect(text).not.toContain(value);
  expect(text).not.toMatch(/"(password|token|email|phone)"\s*:/i);
};

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

describe("T23 admin audit log", () => {
  it("writes one entry per staff and admin account change, with no secrets", async () => {
    const admin = await createUser(["admin"]);
    const otherAdmin = await createUser(["admin"]);
    const client = as(admin);
    const email = `staff-${uid()}@example.com`;

    const created = await client.post("/users/staff", {
      name: "Desk",
      username: `desk-${uid()}`,
      email,
      password: PASSWORD,
      allSpecialties: true,
    });
    expect(created.status).toBe(201);
    const staffId = created.body.data.staff._id;

    const steps = [
      await client.patch(`/users/staff/${staffId}`, { name: "Desk 2" }),
      await client.post(`/users/staff/${staffId}/deactivate`),
      await client.post(`/users/staff/${staffId}/activate`),
      await client.post(`/users/staff/${staffId}/password`, { newPassword: NEW_PASSWORD }),
      await client.patch(`/users/admins/${otherAdmin._id}`, { name: "Boss" }),
      await client.post(`/users/admins/${otherAdmin._id}/password`, { newPassword: NEW_PASSWORD }),
      await client.post(`/users/admins/${otherAdmin._id}/deactivate`),
      await client.post(`/users/admins/${otherAdmin._id}/activate`),
    ];
    for (const res of steps) expect(res.status).toBe(200);

    const entries = await AdminAuditLog.find().sort({ at: 1, _id: 1 }).lean();
    expect(entries.map((e) => e.action)).toEqual([
      "staff.create",
      "staff.update",
      "staff.deactivate",
      "staff.activate",
      "staff.password_reset",
      "admin.update",
      "admin.password_reset",
      "admin.deactivate",
      "admin.activate",
    ]);
    for (const entry of entries) {
      expect(String(entry.actorUserId)).toBe(String(admin._id));
      expect(entry.targetType).toBe("User");
    }
    expect(entries[1].meta.fields).toEqual(["name"]);
    assertNoSecrets(entries, [PASSWORD, NEW_PASSWORD, email]);
  });

  it("does not write an entry when the change is refused", async () => {
    const admin = await createUser(["admin"]);
    const res = await as(admin).post(`/users/admins/${admin._id}/deactivate`);
    expect(res.status).toBe(403);
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  it("records doctor create, update, suspend, reactivate, and delete without contacts or reason", async () => {
    const admin = await createUser(["admin"]);
    const client = as(admin);
    const specialty = await createSpecialty(`card-${uid()}`);
    const email = `doc-${uid()}@example.com`;
    const reason = "Dr away, call 22 333 444";

    const created = await client.post("/doctor/new", {
      fullName: "Dr Test",
      specialtyId: String(specialty._id),
      email,
    });
    expect(created.status).toBe(201);
    const doctorId = created.body.data.doctor._id;

    expect((await client.put(`/doctor/doctors/${doctorId}`, { bio: "Hi", phone: "22333444" })).status)
      .toBe(200);
    expect((await client.post(`/doctor/doctors/${doctorId}/suspend`, { reason })).status).toBe(200);
    expect((await client.post(`/doctor/doctors/${doctorId}/reactivate`)).status).toBe(200);
    expect((await client.delete(`/doctor/doctors/${doctorId}`)).status).toBe(200);

    const entries = await AdminAuditLog.find({ targetType: "Doctor" }).sort({ at: 1, _id: 1 }).lean();
    expect(entries.map((e) => e.action)).toEqual([
      "doctor.create",
      "doctor.update",
      "doctor.suspend",
      "doctor.reactivate",
      "doctor.delete",
    ]);
    expect(entries[1].meta.fields.sort()).toEqual(["bio", "phone"]);
    expect(entries[2].meta.hasReason).toBe(true);
    assertNoSecrets(entries, [email, "22333444", "+216", reason]);
  });

  it("records specialty changes and the resulting clinic mode change", async () => {
    const admin = await createUser(["admin"]);
    const client = as(admin);
    await createSpecialty(`first-${uid()}`);

    const created = await client.post("/specialties", {
      name: { fr: "Dermato", en: "Dermatology", ar: "جلدية" },
    });
    expect(created.status).toBe(201);
    const id = created.body.data.specialty._id || created.body.data.specialty.id;
    expect((await client.patch(`/specialties/${id}`, { displayOrder: 3 })).status).toBe(200);
    expect((await client.delete(`/specialties/${id}`)).status).toBe(200);

    const actions = (await AdminAuditLog.find().sort({ at: 1, _id: 1 }).lean()).map((e) => e.action);
    expect(actions).toEqual([
      "specialty.create",
      "clinic.specialty_mode",
      "specialty.update",
      "specialty.delete",
      "clinic.specialty_mode",
    ]);
  });

  it("drops secret and contact keys from meta", () => {
    expect(
      sanitizeMeta({ fields: ["email"], password: "p", nested: { refreshToken: "t", ok: 1 } })
    ).toEqual({ fields: ["email"], nested: { ok: 1 } });
  });
});

describe("T23 GET /users/audit", () => {
  it.each([["staff"], ["patient"]])("refuses %s", async (role) => {
    const user = await createUser([role], role === "patient"
      ? { username: undefined, email: `p-${uid()}@example.com` }
      : {});
    const res = await as(user).get("/users/audit");
    expect(res.status).toBe(403);
  });

  it("filters by actor, action, and date, and paginates newest first", async () => {
    const admin = await createUser(["admin"], { name: "Alice" });
    const other = await createUser(["admin"]);
    const targetId = new mongoose.Types.ObjectId();
    const base = { targetType: "User", targetId };
    for (let i = 0; i < 3; i += 1) {
      await recordAdminAction({ ...base, actorUserId: admin._id, action: "staff.update" });
    }
    await recordAdminAction({ ...base, actorUserId: other._id, action: "staff.create" });
    await AdminAuditLog.create({
      ...base,
      actorUserId: admin._id,
      action: "staff.activate",
      at: new Date("2020-01-01T00:00:00Z"),
    });

    const client = as(admin);
    const page1 = await client.get("/users/audit?limit=2");
    expect(page1.status).toBe(200);
    expect(page1.body.data.pagination).toMatchObject({ page: 1, limit: 2, total: 5, pages: 3 });
    expect(page1.body.data.entries).toHaveLength(2);
    expect(page1.body.data.entries[1].at <= page1.body.data.entries[0].at).toBe(true);

    const byActor = await client.get(`/users/audit?actor=${other._id}`);
    expect(byActor.body.data.entries.map((e) => e.action)).toEqual(["staff.create"]);

    const byAction = await client.get("/users/audit?action=staff.update");
    expect(byAction.body.data.pagination.total).toBe(3);
    expect(byAction.body.data.entries[0].actor).toEqual({ name: "Alice", username: admin.username });

    const byDate = await client.get("/users/audit?from=2019-12-31&to=2020-01-02");
    expect(byDate.body.data.entries.map((e) => e.action)).toEqual(["staff.activate"]);
  });

  it.each([
    ["actor=nope"],
    ["action=unknown.action"],
    ["from=not-a-date"],
    ["from=2021-01-01&to=2020-01-01"],
  ])("rejects invalid filter %s", async (query) => {
    const admin = await createUser(["admin"]);
    const res = await as(admin).get(`/users/audit?${query}`);
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
  });
});
