const request = require("supertest");
const bcrypt = require("bcrypt");
const User = require("../models/User");
const AuthToken = require("../models/AuthToken");
const PatientProfile = require("../models/PatientProfile");
const RefreshSession = require("../models/RefreshSession");
const { createApp } = require("../app");
const { notificationService } = require("../services/notifications/notificationService");
const { renderPasswordReset } = require("../services/notifications/emailTemplates");
const {
  MAX_RESET_EMAILS_PER_DAY,
  PASSWORD_RESET_TTL_MS,
  hashToken,
  issueAuthToken,
  requestPasswordReset,
} = require("../services/authTokenService");
const { createRefreshSession } = require("../services/refreshSessionService");

const OLD_PASSWORD = "Correct-Horse-9";
const NEW_PASSWORD = "Battery-Staple-42";
let ipCounter = 0;
const nextIp = () => `203.0.113.${++ipCounter}`;
const app = () => createApp({ trustProxy: 1 });
const post = (path, body) =>
  request(app()).post(path).set("X-Forwarded-For", nextIp()).send(body);

const tokenFromLink = (link) => new URL(link).searchParams.get("token");

const createUser = async (overrides = {}) =>
  User.create({
    name: "Amal Patient",
    email: "amal-t36@example.com",
    phone: "+21622123456",
    password: await bcrypt.hash(OLD_PASSWORD, 4),
    roles: ["patient"],
    ...overrides,
  });

const createAdmin = (overrides = {}) =>
  createUser({
    name: "Admin",
    email: "admin-t36@example.com",
    phone: undefined,
    username: "admin.t36",
    roles: ["admin"],
    ...overrides,
  });

const createStaff = () =>
  createUser({
    name: "Desk",
    email: "desk-t36@example.com",
    phone: undefined,
    username: "desk.t36",
    roles: ["staff"],
  });

const issueReset = (userId, now) =>
  issueAuthToken({ userId, purpose: "password_reset", ttlMs: PASSWORD_RESET_TTL_MS, now });

const GENERIC_TITLE = "If this account can reset its password, an email has been sent";

describe("T36 forgot and reset password", () => {
  let sendSpy;

  beforeAll(() => {
    process.env.ACCESS_TOKEN_SECRET ||= "t36-secret-".padEnd(40, "x");
  });

  beforeEach(() => {
    sendSpy = vi
      .spyOn(notificationService, "sendPasswordReset")
      .mockResolvedValue({ status: "sent" });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("forgot emails a patient a hashed, 1 h token in the requested language", async () => {
    const user = await createUser();
    const before = Date.now();
    const res = await post("/auth/password/forgot", {
      identifier: " Amal-T36@Example.com ",
      locale: "ar",
    });
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe(GENERIC_TITLE);

    await vi.waitFor(() => expect(sendSpy).toHaveBeenCalledTimes(1));
    const [{ to, link, locale }] = sendSpy.mock.calls[0];
    expect(to).toBe("amal-t36@example.com");
    expect(locale).toBe("ar");
    expect(link).toMatch(/\/reset-password\?token=/);

    const stored = await AuthToken.findOne({ userId: user._id, purpose: "password_reset" })
      .select("+tokenHash")
      .lean();
    expect(stored.tokenHash).toBe(hashToken(tokenFromLink(link)));
    const ttl = stored.expiresAt.getTime() - before;
    expect(ttl).toBeGreaterThan(PASSWORD_RESET_TTL_MS - 60_000);
    expect(ttl).toBeLessThanOrEqual(PASSWORD_RESET_TTL_MS + 60_000);
  });

  it("forgot works for an admin by username or email", async () => {
    const admin = await createAdmin();
    expect((await requestPasswordReset({ identifier: "Admin.T36" })).sent).toBe(true);
    await AuthToken.deleteMany({ userId: admin._id });
    expect((await requestPasswordReset({ identifier: "admin-t36@example.com" })).sent).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(2);
    expect(sendSpy.mock.calls[0][0].to).toBe("admin-t36@example.com");
  });

  it("answers identically for unknown, staff, and inactive accounts and sends nothing", async () => {
    await createStaff();
    await createUser({ email: "inactive-t36@example.com", isActive: false });
    const known = await createUser();

    const bodies = [];
    for (const identifier of [
      "nobody-t36@example.com",
      "desk.t36",
      "desk-t36@example.com",
      "inactive-t36@example.com",
      known.email,
    ]) {
      const res = await post("/auth/password/forgot", { identifier });
      expect(res.status).toBe(200);
      bodies.push(res.body);
    }
    expect(new Set(bodies.map((body) => JSON.stringify(body))).size).toBe(1);

    await vi.waitFor(() => expect(sendSpy).toHaveBeenCalledTimes(1));
    expect(sendSpy.mock.calls[0][0].to).toBe(known.email);
    expect(await AuthToken.countDocuments({ purpose: "password_reset" })).toBe(1);
  });

  it("rejects an operator object instead of a string", async () => {
    const res = await post("/auth/password/forgot", { identifier: { $gt: "" } });
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
  });

  it("applies a 60 s cooldown and a daily cap", async () => {
    const user = await createUser();
    const start = new Date("2026-12-10T08:00:00Z");
    const at = (ms) => new Date(start.getTime() + ms);

    expect((await requestPasswordReset({ identifier: user.email, now: start })).sent).toBe(true);
    expect((await requestPasswordReset({ identifier: user.email, now: at(30_000) })).sent).toBe(false);
    for (let i = 1; i < MAX_RESET_EMAILS_PER_DAY; i += 1) {
      const result = await requestPasswordReset({ identifier: user.email, now: at(i * 61_000) });
      expect(result.sent).toBe(true);
    }
    const capped = await requestPasswordReset({ identifier: user.email, now: at(3_600_000) });
    expect(capped.sent).toBe(false);
  });

  it("reset sets the password, is single-use, and revokes every session", async () => {
    const user = await createUser();
    const token = await issueReset(user._id);
    const other = await issueReset(user._id);
    await createRefreshSession(user._id);
    await createRefreshSession(user._id);

    const res = await post("/auth/password/reset", { token, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.passwordReset).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain(token);

    const updated = await User.findById(user._id).select("+password");
    expect(await bcrypt.compare(NEW_PASSWORD, updated.password)).toBe(true);
    expect(await RefreshSession.countDocuments({ userId: user._id, revokedAt: null })).toBe(0);
    expect(
      await RefreshSession.countDocuments({ userId: user._id, revokedReason: "password_reset" })
    ).toBe(2);

    const again = await post("/auth/password/reset", { token, password: "Another-Pass-77" });
    expect(again.status).toBe(400);
    expect(again.body.data.code).toBe("RESET_TOKEN_INVALID");
    // Other links still in the inbox stop working too.
    expect((await post("/auth/password/reset", { token: other, password: "Another-Pass-77" })).status).toBe(400);

    const login = await post("/auth/login", { identifier: user.email, password: NEW_PASSWORD });
    expect(login.status).toBe(200);
  });

  it("rejects an expired token", async () => {
    const user = await createUser();
    const token = await issueReset(user._id, new Date(Date.now() - PASSWORD_RESET_TTL_MS - 1000));
    const res = await post("/auth/password/reset", { token, password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("RESET_TOKEN_INVALID");
  });

  it("does not accept an email verification token", async () => {
    const user = await createUser();
    const token = await issueAuthToken({ userId: user._id, purpose: "email_verify", ttlMs: 60_000 });
    const res = await post("/auth/password/reset", { token, password: NEW_PASSWORD });
    expect(res.body.data.code).toBe("RESET_TOKEN_INVALID");
  });

  it("a weak password fails with WEAK_PASSWORD and keeps the link usable", async () => {
    const user = await createUser();
    const token = await issueReset(user._id);
    for (const password of ["short", "1234567890123", user.email]) {
      const res = await post("/auth/password/reset", { token, password });
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe("WEAK_PASSWORD");
    }
    const ok = await post("/auth/password/reset", { token, password: NEW_PASSWORD });
    expect(ok.status).toBe(200);
  });

  it("a staff token cannot reset a password", async () => {
    const staff = await createStaff();
    const token = await issueReset(staff._id);
    const res = await post("/auth/password/reset", { token, password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("RESET_TOKEN_INVALID");
    const unchanged = await User.findById(staff._id).select("+password");
    expect(await bcrypt.compare(OLD_PASSWORD, unchanged.password)).toBe(true);
  });

  it("resetting from the emailed link also verifies an unverified patient", async () => {
    const user = await createUser({ emailVerified: false });
    await PatientProfile.create({ firstName: "Amal", userId: user._id, email: user.email });
    const token = await issueReset(user._id);
    expect((await post("/auth/password/reset", { token, password: NEW_PASSWORD })).status).toBe(200);
    expect((await User.findById(user._id)).emailVerified).toBe(true);
    expect((await PatientProfile.findOne({ userId: user._id })).emailVerified).toBe(true);
  });

  it("renders the reset email in each language with an escaped link", () => {
    const link = "https://clinic.example/reset-password?token=a&b=<x>";
    for (const locale of ["fr", "en", "ar"]) {
      const email = renderPasswordReset({ locale, link, branding: { name: "Clinic" } });
      expect(email.subject).toBeTruthy();
      expect(email.html).toContain("&lt;x&gt;");
      expect(email.text).toContain(link);
      expect(email.html).toContain(`dir="${locale === "ar" ? "rtl" : "ltr"}"`);
    }
  });
});
