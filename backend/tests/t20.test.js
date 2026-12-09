const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const { createApp } = require("../app");
const adminService = require("../services/adminService");

const PASSWORD = "Correct-Horse-9";
const NEW_PASSWORD = "Battery-Staple-42";
const SECRET = "x".repeat(40);
const ORIGIN = "http://localhost:5173";

const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

const tokenFor = (user) =>
  jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);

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
  const auth = (req) => req.set("Authorization", `Bearer ${tokenFor(user)}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
    patch: (url, body) => auth(request(app).patch(url)).send(body),
    delete: (url) => auth(request(app).delete(url)),
  };
};

const activeAdminCount = () => User.countDocuments({ roles: "admin", isActive: true });

let previousOrigin;

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
  previousOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = ORIGIN;
});

afterAll(() => {
  if (previousOrigin === undefined) delete process.env.APP_ORIGIN;
  else process.env.APP_ORIGIN = previousOrigin;
});

describe("T20 only admins manage admins", () => {
  it.each([
    ["staff", ["staff"]],
    ["patient", ["patient"]],
  ])("refuses %s on every admin route", async (_label, roles) => {
    const actor = await createUser(roles, roles.includes("patient")
      ? { username: undefined, email: `p-${uid()}@example.com` }
      : {});
    const admin = await createUser(["admin"]);
    const client = as(actor);
    const responses = await Promise.all([
      client.get("/users/admins"),
      client.post("/users/admins", { name: "X", username: `x-${uid()}`, password: NEW_PASSWORD }),
      client.patch(`/users/admins/${admin._id}`, { name: "Y" }),
      client.post(`/users/admins/${admin._id}/deactivate`),
      client.post(`/users/admins/${admin._id}/activate`),
      client.post(`/users/admins/${admin._id}/demote`, {}),
      client.post(`/users/admins/${admin._id}/password`, { newPassword: NEW_PASSWORD }),
    ]);
    for (const res of responses) expect(res.status).toBe(403);
    const fresh = await User.findById(admin._id);
    expect(fresh.isActive).toBe(true);
    expect(fresh.roles).toEqual(["admin"]);
  });

  it("an admin creates, lists, and renames another admin without exposing passwords", async () => {
    const admin = await createUser(["admin"]);
    const username = `new-${uid()}`;
    const created = await as(admin).post("/users/admins", {
      name: "Second Admin",
      username,
      password: NEW_PASSWORD,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.admin.roles).toEqual(["admin"]);
    expect(created.body.data.admin.password).toBeUndefined();

    const list = await as(admin).get("/users/admins");
    expect(list.status).toBe(200);
    const usernames = list.body.data.admins.map((a) => a.username);
    expect(usernames).toContain(username);
    expect(JSON.stringify(list.body)).not.toContain("password");

    const renamed = await as(admin).patch(`/users/admins/${created.body.data.admin._id}`, {
      name: "Renamed",
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.admin.name).toBe("Renamed");
  });

  it("ignores a role smuggled into the create body", async () => {
    const admin = await createUser(["admin"]);
    const res = await as(admin).post("/users/staff", {
      name: "Staff",
      username: `s-${uid()}`,
      password: NEW_PASSWORD,
      role: "admin",
      roles: ["admin"],
    });
    expect(res.status).toBe(201);
    expect(res.body.data.staff.roles).toEqual(["staff"]);
  });

  it("returns 404 ADMIN_NOT_FOUND for a staff id on admin routes", async () => {
    const admin = await createUser(["admin"]);
    const staff = await createUser(["staff"]);
    const res = await as(admin).post(`/users/admins/${staff._id}/deactivate`);
    expect(res.status).toBe(404);
    expect(res.body.data.code).toBe("ADMIN_NOT_FOUND");
  });
});

describe("T20 self-protection and last-admin guard", () => {
  it("an admin cannot deactivate, demote, or reset themselves", async () => {
    const admin = await createUser(["admin"]);
    await createUser(["admin"]);
    const client = as(admin);
    const responses = await Promise.all([
      client.post(`/users/admins/${admin._id}/deactivate`),
      client.post(`/users/admins/${admin._id}/demote`, {}),
      client.post(`/users/admins/${admin._id}/password`, { newPassword: NEW_PASSWORD }),
      client.delete(`/users/${admin._id}`),
    ]);
    for (const res of responses) {
      expect(res.status).toBe(403);
      expect(res.body.data.code).toBe("CANNOT_TARGET_SELF");
    }
    const fresh = await User.findById(admin._id);
    expect(fresh.isActive).toBe(true);
    expect(fresh.roles).toEqual(["admin"]);
  });

  it("deactivating the last active admin returns LAST_ADMIN and changes nothing", async () => {
    await User.updateMany({ roles: "admin" }, { $set: { isActive: false } });
    const last = await createUser(["admin"]);
    await expect(adminService.deactivateAdmin(last._id)).rejects.toMatchObject({
      code: "LAST_ADMIN",
    });
    expect((await User.findById(last._id)).isActive).toBe(true);
  });

  it("demoting the last active admin returns LAST_ADMIN and keeps the role", async () => {
    await User.updateMany({ roles: "admin" }, { $set: { isActive: false } });
    const last = await createUser(["admin"]);
    await expect(adminService.demoteAdmin(last._id, {})).rejects.toMatchObject({
      code: "LAST_ADMIN",
    });
    expect((await User.findById(last._id)).roles).toEqual(["admin"]);
  });

  it("two admins deactivating each other at once leave one active admin", async () => {
    await User.updateMany({ roles: "admin" }, { $set: { isActive: false } });
    const a = await createUser(["admin"]);
    const b = await createUser(["admin"]);
    const [resA, resB] = await Promise.all([
      as(a).post(`/users/admins/${b._id}/deactivate`),
      as(b).post(`/users/admins/${a._id}/deactivate`),
    ]);
    expect(await activeAdminCount()).toBeGreaterThanOrEqual(1);
    const statuses = [resA.status, resB.status];
    expect(statuses.filter((s) => s === 200).length).toBeLessThanOrEqual(1);
    for (const res of [resA, resB]) {
      if (res.status !== 200) expect(res.body.data.code).toMatch(/LAST_ADMIN|UNAUTHORIZED/);
    }
  });

  it("the generic DELETE /users/:id applies the last-admin guard", async () => {
    await User.updateMany({ roles: "admin" }, { $set: { isActive: false } });
    const last = await createUser(["admin"]);
    const { deactivateUser } = require("../services/userService");
    await expect(deactivateUser(last._id)).rejects.toMatchObject({ code: "LAST_ADMIN" });
    expect((await User.findById(last._id)).isActive).toBe(true);
  });

  it("an admin deactivates and reactivates another admin, who loses access meanwhile", async () => {
    const admin = await createUser(["admin"]);
    const other = await createUser(["admin"]);
    const off = await as(admin).post(`/users/admins/${other._id}/deactivate`);
    expect(off.status).toBe(200);
    expect(off.body.data.admin.isActive).toBe(false);
    expect((await as(other).get("/users/admins")).status).toBe(401);

    const on = await as(admin).post(`/users/admins/${other._id}/activate`);
    expect(on.status).toBe(200);
    expect((await as(other).get("/users/admins")).status).toBe(200);
  });

  it("an admin demotes another admin to staff", async () => {
    const admin = await createUser(["admin"]);
    const other = await createUser(["admin"]);
    const res = await as(admin).post(`/users/admins/${other._id}/demote`, {});
    expect(res.status).toBe(200);
    expect(res.body.data.admin.roles).toEqual(["staff"]);
    expect((await as(other).get("/users/admins")).status).toBe(403);
  });
});

describe("T20 admin password reset revokes sessions", () => {
  it("the other admin's refresh token stops working", async () => {
    const admin = await createUser(["admin"]);
    const other = await createUser(["admin"]);

    const login = await request(createApp())
      .post("/auth/login")
      .send({ identifier: other.username, password: PASSWORD });
    expect(login.status).toBe(200);
    const jwtCookie = (res) =>
      res.headers["set-cookie"].find((c) => c.startsWith("jwt=")).split(";")[0];
    let refreshCookie = jwtCookie(login);
    const csrfToken = "c".repeat(64);
    const refresh = () =>
      request(createApp())
        .get("/auth/refresh")
        .set("Origin", ORIGIN)
        .set("x-csrf-token", csrfToken)
        .set("Cookie", [refreshCookie, `csrfToken=${csrfToken}`]);

    const first = await refresh();
    expect(first.status).toBe(200);
    // T22: refresh rotates the token; keep the newest one.
    refreshCookie = jwtCookie(first);

    const weak = await as(admin).post(`/users/admins/${other._id}/password`, {
      newPassword: "short",
    });
    expect(weak.status).toBe(400);
    expect(weak.body.data.code).toBe("WEAK_PASSWORD");

    const reset = await as(admin).post(`/users/admins/${other._id}/password`, {
      newPassword: NEW_PASSWORD,
    });
    expect(reset.status).toBe(200);
    expect(JSON.stringify(reset.body)).not.toContain(NEW_PASSWORD);

    expect((await refresh()).status).toBe(401);
    const fresh = await User.findById(other._id).select("+password");
    expect(await bcrypt.compare(NEW_PASSWORD, fresh.password)).toBe(true);
  });
});
