const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const { createApp } = require("../app");

const PASSWORD = "Correct-Horse-9";
const SECRET = "x".repeat(40);

// Each request uses its own client IP so the login limiters do not interfere.
let ipCounter = 0;
const nextIp = () => `198.51.100.${++ipCounter}`;

const login = (body) =>
  request(createApp({ trustProxy: 1 }))
    .post("/auth/login")
    .set("X-Forwarded-For", nextIp())
    .send(body);

const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

const createAdmin = async () =>
  User.create({
    name: "Admin",
    username: `admin-${uid()}`,
    password: await bcrypt.hash(PASSWORD, 4),
    roles: ["admin"],
  });

const asAdmin = async () => {
  const admin = await createAdmin();
  return jwt.sign({ userInfo: { id: admin._id } }, process.env.ACCESS_TOKEN_SECRET);
};

const postStaff = async (body) => {
  const token = await asAdmin();
  return request(createApp())
    .post("/users/staff")
    .set("Authorization", `Bearer ${token}`)
    .send(body);
};

const staffBody = (overrides = {}) => ({
  name: "Reception",
  username: `desk.${uid()}`,
  password: PASSWORD,
  specialtyIds: [],
  ...overrides,
});

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

describe("T18 staff creation with a username", () => {
  it("creates staff with a username and no email", async () => {
    const body = staffBody({ username: "  Desk.Front_1 " });
    const res = await postStaff(body);
    expect(res.status).toBe(201);
    expect(res.body.data.staff.username).toBe("desk.front_1");
    expect(res.body.data.staff.email).toBeUndefined();
    expect(res.body.data.staff.password).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
  });

  it("accepts an optional email", async () => {
    const res = await postStaff(staffBody({ email: ` Desk-${uid()}@Clinic.tn ` }));
    expect(res.status).toBe(201);
    expect(res.body.data.staff.email).toMatch(/^desk-.*@clinic\.tn$/);
  });

  it("creates scoped staff in multi-specialty mode", async () => {
    await ClinicConfig.updateOne(
      { singletonKey: "default" },
      { $set: { specialtyMode: "multi" } },
      { upsert: true }
    );
    const specialty = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });
    const res = await postStaff(staffBody({ specialtyIds: [String(specialty._id)] }));
    expect(res.status).toBe(201);
    expect(res.body.data.staff.specialtyIds.map(String)).toEqual([String(specialty._id)]);
    await ClinicConfig.deleteMany({});
  });

  it.each([
    ["too short", "ab"],
    ["too long", "a".repeat(33)],
    ["a space", "front desk"],
    ["an @", "desk@clinic"],
    ["an accent", "réception"],
    ["missing", undefined],
    ["not a string", { $gt: "" }],
  ])("rejects a username with %s (INVALID_USERNAME)", async (_label, username) => {
    const res = await postStaff(staffBody({ username }));
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("INVALID_USERNAME");
  });

  it("accepts the 3 and 32 character bounds", async () => {
    expect((await postStaff(staffBody({ username: `a${uid().slice(-2)}` }))).status).toBe(201);
    expect((await postStaff(staffBody({ username: `${uid()}`.padEnd(32, "z") }))).status).toBe(201);
  });

  it("rejects a duplicate username regardless of case (USERNAME_EXISTS)", async () => {
    const username = `desk-${uid()}`;
    expect((await postStaff(staffBody({ username }))).status).toBe(201);
    const res = await postStaff(staffBody({ username: username.toUpperCase() }));
    expect(res.status).toBe(409);
    expect(res.body.data.code).toBe("USERNAME_EXISTS");
  });

  it("rejects a password equal to the username", async () => {
    const res = await postStaff(staffBody({ username: "frontdesk01", password: "FrontDesk01" }));
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("WEAK_PASSWORD");
  });

  it("only an admin can create staff", async () => {
    const staff = await User.create({
      name: "Staff",
      username: `staff-${uid()}`,
      password: "x",
      roles: ["staff"],
    });
    const token = jwt.sign({ userInfo: { id: staff._id } }, process.env.ACCESS_TOKEN_SECRET);
    const res = await request(createApp())
      .post("/users/staff")
      .set("Authorization", `Bearer ${token}`)
      .send(staffBody());
    expect(res.status).toBe(403);
  });

  it("still requires an email for patients", async () => {
    await expect(
      User.create({ name: "P", password: "x", roles: ["patient"] })
    ).rejects.toThrow(/email/);
  });
});

describe("T18 login by username or email", () => {
  const createPatient = async () =>
    User.create({
      name: "Amal",
      email: `amal-${uid()}@example.com`,
      phone: "+21622123456",
      password: await bcrypt.hash(PASSWORD, 4),
      roles: ["patient"],
    });

  const createStaffUser = async (roles = ["staff"]) =>
    User.create({
      name: "Desk",
      username: `desk-${uid()}`,
      email: `desk-${uid()}@clinic.tn`,
      password: await bcrypt.hash(PASSWORD, 4),
      roles,
    });

  it("staff and admin log in with their username, case-insensitively", async () => {
    for (const roles of [["staff"], ["admin"]]) {
      const user = await createStaffUser(roles);
      const res = await login({ identifier: ` ${user.username.toUpperCase()} `, password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.data.roles).toEqual(roles);
      expect(res.body.data.username).toBe(user.username);
      expect(res.body.data.password).toBeUndefined();
    }
  });

  it("patients log in with their email", async () => {
    const patient = await createPatient();
    const res = await login({ identifier: patient.email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.roles).toEqual(["patient"]);
  });

  it("staff cannot log in with an email", async () => {
    const staff = await createStaffUser();
    const res = await login({ identifier: staff.email, password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.data.code).toBe("INVALID_CREDENTIALS");
  });

  it("admin cannot log in with an email", async () => {
    const admin = await createStaffUser(["admin"]);
    const res = await login({ identifier: admin.email, password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.data.code).toBe("INVALID_CREDENTIALS");
  });

  it("a patient cannot log in with a username", async () => {
    const patient = await createPatient();
    // Even if a username were somehow stored on a patient account.
    await User.updateOne({ _id: patient._id }, { $set: { username: `pat-${uid()}` } });
    const { username } = await User.findById(patient._id);
    const res = await login({ identifier: username, password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.data.code).toBe("INVALID_CREDENTIALS");
  });

  it("an unknown username gives the same generic error", async () => {
    const res = await login({ identifier: "nobody-here", password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.data.code).toBe("INVALID_CREDENTIALS");
  });
});

describe("T18 the password is never returned or logged", () => {
  it("staff creation, listing and login do not expose or log the password", async () => {
    const methods = ["log", "info", "warn", "error", "debug"];
    const spies = methods.map((method) => vi.spyOn(console, method));
    try {
      const body = staffBody();
      const created = await postStaff(body);
      expect(created.status).toBe(201);

      const token = await asAdmin();
      const listed = await request(createApp())
        .get("/users/staff")
        .set("Authorization", `Bearer ${token}`);
      expect(listed.status).toBe(200);

      const loggedIn = await login({ identifier: body.username, password: PASSWORD });
      expect(loggedIn.status).toBe(200);
      const failed = await login({ identifier: body.username, password: `${PASSWORD}x` });
      expect(failed.status).toBe(401);

      for (const res of [created, listed, loggedIn, failed]) {
        expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
        expect(JSON.stringify(res.body)).not.toMatch(/"password"/);
      }
      const logged = spies.flatMap((spy) => spy.mock.calls).map((call) => JSON.stringify(call));
      expect(logged.join("\n")).not.toContain(PASSWORD);
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });
});
