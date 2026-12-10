const request = require("supertest");
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/User");
const { createApp } = require("../app");
const {
  BCRYPT_COST,
  isPasswordAcceptable,
  assertPasswordPolicy,
} = require("../services/passwordPolicy");
const { createStaff, setStaffPassword } = require("../services/staffService");
const { changeUserPassword } = require("../services/passwordService");

const SECRET = "x".repeat(40);
const PASSWORD = "Correct-Horse-9";

// Each test uses its own client IP so the shared limiters do not interfere.
let ipCounter = 0;
const nextIp = () => `203.0.113.${++ipCounter}`;

const app = () => createApp({ trustProxy: 1 });
const login = (body, ip) =>
  request(app()).post("/auth/login").set("X-Forwarded-For", ip).send(body);
const register = (body, ip) =>
  request(app())
    .post("/auth/register")
    .set("X-Forwarded-For", ip)
    .send({ acceptPrivacy: true, ...body });

const createUser = async (overrides = {}) =>
  User.create({
    name: "Amal",
    email: "amal-t17@example.com",
    phone: "+21622123456",
    password: await bcrypt.hash(PASSWORD, 4),
    roles: ["patient"],
    ...overrides,
  });

const rounds = (hash) => Number(hash.split("$")[2]);

describe("T17 password policy", () => {
  it.each([
    ["short", "Abcdef123"],
    ["all digits", "12345678901"],
    ["equal to email", "Amal@Example.com"],
    ["equal to username", "reception01"],
    ["not a string", 1234567890123],
  ])("rejects a password that is %s", (_label, password) => {
    const context = { email: "amal@example.com", username: "Reception01" };
    expect(isPasswordAcceptable(password, context)).toBe(false);
    expect(() => assertPasswordPolicy(password, context)).toThrow(
      expect.objectContaining({ code: "WEAK_PASSWORD" })
    );
  });

  it("accepts a 10-character password that is not all digits", () => {
    expect(isPasswordAcceptable("abcdefghij", { email: "a@example.com" })).toBe(true);
    expect(isPasswordAcceptable("1234567890a")).toBe(true);
  });

  it("uses bcrypt cost 12 for admin set and self-change", async () => {
    expect(BCRYPT_COST).toBe(12);
    const staff = await User.create({
      name: "Staff",
      email: `staff-${new mongoose.Types.ObjectId()}@example.com`,
      password: await bcrypt.hash(PASSWORD, 4),
      roles: ["staff"],
    });
    await expect(setStaffPassword(staff._id, staff.email.toUpperCase()))
      .rejects.toMatchObject({ code: "WEAK_PASSWORD" });
    await setStaffPassword(staff._id, "Admin-set-pass-1");
    let stored = await User.findById(staff._id).select("+password");
    expect(rounds(stored.password)).toBe(12);

    await changeUserPassword(staff._id, "Admin-set-pass-1", "Self-changed-2");
    stored = await User.findById(staff._id).select("+password");
    expect(rounds(stored.password)).toBe(12);
  });

  it("applies the policy to staff creation", async () => {
    await expect(createStaff({
      name: "Digits",
      username: "digits",
      email: "digits@example.com",
      password: "12345678901234",
    })).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
  });
});

describe("T17 login hardening", () => {
  beforeEach(() => {
    process.env.ACCESS_TOKEN_SECRET = SECRET;
  });

  it.each([
    [{ email: { $gt: "" }, password: PASSWORD }],
    [{ identifier: { $gt: "" }, password: PASSWORD }],
    [{ email: "amal-t17@example.com", password: { $gt: "" } }],
    [{ identifier: ["amal-t17@example.com"], password: PASSWORD }],
  ])("rejects non-string fields %j with 400 VALIDATION_ERROR", async (body) => {
    await createUser();
    const res = await login(body, nextIp());
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
    expect(res.body.data.accessToken).toBeUndefined();
  });

  it("trims and lowercases the identifier before lookup", async () => {
    await createUser();
    const viaEmail = await login({ email: "  AMAL-t17@Example.COM ", password: PASSWORD }, nextIp());
    expect(viaEmail.status).toBe(200);
    const viaIdentifier = await login(
      { identifier: "Amal-T17@example.com", password: PASSWORD },
      nextIp()
    );
    expect(viaIdentifier.status).toBe(200);
  });

  it("does not reveal an inactive account to a wrong password", async () => {
    await createUser({ isActive: false });
    const ip = nextIp();
    const wrong = await login({ identifier: "amal-t17@example.com", password: "wrong-password" }, ip);
    expect(wrong.status).toBe(401);
    expect(wrong.body.data.code).toBe("INVALID_CREDENTIALS");
    const right = await login({ identifier: "amal-t17@example.com", password: PASSWORD }, ip);
    expect(right.status).toBe(403);
  });

  it("limits login per IP and identifier", async () => {
    await createUser();
    const ip = nextIp();
    for (let i = 0; i < 10; i += 1) {
      const res = await login({ identifier: "amal-t17@example.com", password: "wrong" }, ip);
      expect(res.status).toBe(401);
    }
    // Same identifier, different case: still the same bucket.
    const blocked = await login({ identifier: "AMAL-t17@example.com", password: PASSWORD }, ip);
    expect(blocked.status).toBe(429);
    expect(blocked.body.data.code).toBe("RATE_LIMITED");

    // Another identifier from the same IP, and the same identifier from another IP, still work.
    const other = await login({ identifier: "someone@example.com", password: "wrong" }, ip);
    expect(other.status).toBe(401);
    const otherIp = await login({ identifier: "amal-t17@example.com", password: PASSWORD }, nextIp());
    expect(otherIp.status).toBe(200);
  });

  it("limits login per IP across identifiers", async () => {
    const ip = nextIp();
    for (let i = 0; i < 50; i += 1) {
      const res = await login({ identifier: `user${i}@example.com`, password: "wrong" }, ip);
      expect(res.status).toBe(401);
    }
    const blocked = await login({ identifier: "user-last@example.com", password: "wrong" }, ip);
    expect(blocked.status).toBe(429);
  }, 120000);
});

describe("T17 registration hardening", () => {
  beforeEach(() => {
    process.env.ACCESS_TOKEN_SECRET = SECRET;
  });

  const valid = {
    name: "Sami",
    email: "  Sami.T17@Example.com ",
    phone: "+21698765432",
    password: "Long-enough-1",
  };

  it.each([
    [{ ...valid, email: { $gt: "" } }],
    [{ ...valid, password: { $gt: "" } }],
    [{ ...valid, name: { $ne: null } }],
  ])("rejects non-string fields %j with 400 VALIDATION_ERROR", async (body) => {
    const res = await register(body, nextIp());
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
    expect(await User.countDocuments()).toBe(0);
  });

  it.each([
    ["short", "Short-1"],
    ["all digits", "12345678901"],
    ["equal to email", "sami.t17@example.com"],
  ])("rejects a %s password with WEAK_PASSWORD", async (_label, password) => {
    const res = await register({ ...valid, password }, nextIp());
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("WEAK_PASSWORD");
    expect(await User.countDocuments()).toBe(0);
  });

  it("stores a normalized email with a cost-12 hash and rejects a case-variant duplicate", async () => {
    const res = await register(valid, nextIp());
    expect(res.status).toBe(200);
    const stored = await User.findOne({ email: "sami.t17@example.com" }).select("+password");
    expect(stored).toBeTruthy();
    expect(rounds(stored.password)).toBe(12);

    const dup = await register(
      { ...valid, email: "SAMI.t17@example.com", phone: "+21698000000" },
      nextIp()
    );
    expect(dup.status).toBe(409);
    expect(dup.body.data.code).toBe("USER_ALREADY_EXISTS");
  });
});
