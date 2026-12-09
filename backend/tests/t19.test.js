const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const { createApp } = require("../app");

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
    password: await bcrypt.hash(PASSWORD, 4),
    roles,
    ...(roles.includes("patient")
      ? { email: `p-${uid()}@example.com`, phone: `+2162${uid().replace(/\D/g, "").padEnd(7, "1").slice(0, 7)}` }
      : { username: `u-${uid()}` }),
    ...extra,
  });

const changePassword = (user, body) =>
  request(createApp())
    .post("/auth/password/change")
    .set("Authorization", `Bearer ${tokenFor(user)}`)
    .send(body);

const passwordMatches = async (user, password) => {
  const fresh = await User.findById(user._id).select("+password");
  return bcrypt.compare(password, fresh.password);
};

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

describe("T19 POST /auth/password/change", () => {
  it("refuses staff with 403 PASSWORD_MANAGED_BY_ADMIN and keeps the password", async () => {
    const staff = await createUser(["staff"]);
    const res = await changePassword(staff, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      status: "fail",
      data: {
        title: "Staff passwords are managed by an administrator",
        code: "PASSWORD_MANAGED_BY_ADMIN",
      },
    });
    expect(await passwordMatches(staff, PASSWORD)).toBe(true);
  });

  it.each([
    ["admin", ["admin"]],
    ["patient", ["patient"]],
  ])("lets a %s change it with the current password", async (_label, roles) => {
    const user = await createUser(roles);
    const res = await changePassword(user, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain(NEW_PASSWORD);
    expect(await passwordMatches(user, NEW_PASSWORD)).toBe(true);
  });

  it("rejects an admin with a wrong current password", async () => {
    const admin = await createUser(["admin"]);
    const res = await changePassword(admin, {
      currentPassword: "Wrong-Password-1",
      newPassword: NEW_PASSWORD,
    });
    expect(res.status).toBe(401);
    expect(res.body.data.code).toBe("CURRENT_PASSWORD_INVALID");
    expect(await passwordMatches(admin, PASSWORD)).toBe(true);
  });
});

describe("T19 admin reset revokes staff sessions", () => {
  const refreshWith = (cookies, csrfToken) =>
    request(createApp())
      .get("/auth/refresh")
      .set("Origin", ORIGIN)
      .set("x-csrf-token", csrfToken)
      .set("Cookie", cookies);

  it("the staff member's old refresh token no longer works", async () => {
    const staff = await createUser(["staff"]);
    const admin = await createUser(["admin"]);

    const loginRes = await request(createApp())
      .post("/auth/login")
      .send({ identifier: staff.username, password: PASSWORD });
    expect(loginRes.status).toBe(200);
    const refreshCookie = loginRes.headers["set-cookie"]
      .find((c) => c.startsWith("jwt="))
      .split(";")[0];

    const csrfToken = "c".repeat(64);
    const before = await refreshWith([refreshCookie, `csrfToken=${csrfToken}`], csrfToken);
    expect(before.status).toBe(200);
    // T22: refresh rotates the token; keep the newest one.
    const rotated = before.headers["set-cookie"]
      .find((c) => c.startsWith("jwt="))
      .split(";")[0];
    const cookies = [rotated, `csrfToken=${csrfToken}`];

    const reset = await request(createApp())
      .post(`/users/staff/${staff._id}/password`)
      .set("Authorization", `Bearer ${tokenFor(admin)}`)
      .send({ newPassword: NEW_PASSWORD });
    expect(reset.status).toBe(200);

    const after = await refreshWith(cookies, csrfToken);
    expect(after.status).toBe(401);
    expect(after.body.data.code).toBe("UNAUTHORIZED");
  });
});
