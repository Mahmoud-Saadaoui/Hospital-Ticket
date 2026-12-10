const request = require("supertest");
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/User");
const AuthToken = require("../models/AuthToken");
const ContactRegistry = require("../models/ContactRegistry");
const PatientProfile = require("../models/PatientProfile");
const NotificationDelivery = require("../models/NotificationDelivery");
const { createApp } = require("../app");
const { notificationService } = require("../services/notifications/notificationService");
const { renderEmailVerification } = require("../services/notifications/emailTemplates");
const {
  EMAIL_VERIFY_TTL_MS,
  hashToken,
  issueAuthToken,
  resendVerificationEmail,
} = require("../services/authTokenService");
const { bookAppointment } = require("../services/bookingService");
const { createAppointment } = require("../controller/appointmentController");

const PASSWORD = "Correct-Horse-9";
let ipCounter = 0;
const nextIp = () => `198.51.100.${++ipCounter}`;
const app = () => createApp({ trustProxy: 1 });
const post = (path, body) =>
  request(app()).post(path).set("X-Forwarded-For", nextIp()).send(body);

const tokenFromLink = (link) => new URL(link).searchParams.get("token");

const createPatient = async (overrides = {}) =>
  User.create({
    name: "Amal Patient",
    email: "amal-t35@example.com",
    phone: "+21622123456",
    password: await bcrypt.hash(PASSWORD, 4),
    roles: ["patient"],
    ...overrides,
  });

const fakeRes = () => {
  const res = {};
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

describe("T35 email verification", () => {
  let sendSpy;

  beforeAll(async () => {
    process.env.ACCESS_TOKEN_SECRET ||= "t35-secret-".padEnd(40, "x");
    // Same as task06: register writes the contact registry inside a
    // transaction, which fails if the collection's catalog is not settled yet.
    await ContactRegistry.createCollection();
    await ContactRegistry.syncIndexes();
  });

  beforeEach(() => {
    sendSpy = vi
      .spyOn(notificationService, "sendEmailVerification")
      .mockResolvedValue({ status: "sent" });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("register creates an unverified patient and emails a hashed 24 h token", async () => {
    const before = Date.now();
    const res = await post("/auth/register", {
      name: "Amal Patient",
      email: "Amal-T35@Example.com",
      phone: "+21622123456",
      password: PASSWORD,
      locale: "ar",
      acceptPrivacy: true,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.emailVerified).toBe(false);

    const user = await User.findOne({ email: "amal-t35@example.com" });
    expect(user.emailVerified).toBe(false);

    expect(sendSpy).toHaveBeenCalledTimes(1);
    const [{ to, link, locale }] = sendSpy.mock.calls[0];
    expect(to).toBe("amal-t35@example.com");
    expect(locale).toBe("ar");
    expect(link).toMatch(/\/verify-email\?token=/);
    const token = tokenFromLink(link);

    const stored = await AuthToken.findOne({ userId: user._id }).select("+tokenHash").lean();
    expect(stored.purpose).toBe("email_verify");
    expect(stored.tokenHash).toBe(hashToken(token));
    expect(stored.tokenHash).not.toContain(token);
    const ttl = stored.expiresAt.getTime() - before;
    expect(ttl).toBeGreaterThan(EMAIL_VERIFY_TTL_MS - 60_000);
    expect(ttl).toBeLessThanOrEqual(EMAIL_VERIFY_TTL_MS + 60_000);
  });

  it("has a TTL index on expiresAt", async () => {
    const indexes = await AuthToken.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
      ])
    );
  });

  it("verify marks the user and the profile verified; the token is single-use", async () => {
    const user = await createPatient();
    await PatientProfile.create({ firstName: "Amal", userId: user._id, email: user.email });
    const token = await issueAuthToken({
      userId: user._id,
      purpose: "email_verify",
      ttlMs: EMAIL_VERIFY_TTL_MS,
    });
    const other = await issueAuthToken({
      userId: user._id,
      purpose: "email_verify",
      ttlMs: EMAIL_VERIFY_TTL_MS,
    });

    const ok = await post("/auth/email/verify", { token });
    expect(ok.status).toBe(200);
    expect(ok.body.data.emailVerified).toBe(true);
    expect((await User.findById(user._id)).emailVerified).toBe(true);
    expect((await PatientProfile.findOne({ userId: user._id })).emailVerified).toBe(true);

    const again = await post("/auth/email/verify", { token });
    expect(again.status).toBe(400);
    expect(again.body.data.code).toBe("EMAIL_TOKEN_INVALID");
    // Older links stop working once the address is verified.
    expect((await post("/auth/email/verify", { token: other })).status).toBe(400);
  });

  it("rejects expired, unknown, wrong-purpose, and non-string tokens", async () => {
    const user = await createPatient();
    const expired = await issueAuthToken({
      userId: user._id,
      purpose: "email_verify",
      ttlMs: EMAIL_VERIFY_TTL_MS,
      now: new Date(Date.now() - EMAIL_VERIFY_TTL_MS - 1000),
    });
    const reset = await issueAuthToken({
      userId: user._id,
      purpose: "password_reset",
      ttlMs: 60 * 60 * 1000,
    });
    for (const token of [expired, reset, "nope", { $ne: null }]) {
      const res = await post("/auth/email/verify", { token });
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe("EMAIL_TOKEN_INVALID");
    }
    expect((await User.findById(user._id)).emailVerified).toBe(false);
  });

  it("resend answers generically whether or not an email is sent", async () => {
    await createPatient();
    await createPatient({ email: "verified-t35@example.com", emailVerified: true, phone: "+21622000001" });
    await User.create({
      name: "Staff",
      username: "staff-t35",
      email: "staff-t35@example.com",
      password: "hash",
      roles: ["staff"],
    });

    const bodies = [];
    for (const email of [
      "amal-t35@example.com",
      "unknown-t35@example.com",
      "verified-t35@example.com",
      "staff-t35@example.com",
      "amal-t35@example.com", // inside the cooldown
    ]) {
      const res = await post("/auth/email/resend", { email });
      expect(res.status).toBe(200);
      bodies.push(res.body);
    }
    expect(new Set(bodies.map((body) => JSON.stringify(body))).size).toBe(1);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy.mock.calls[0][0].to).toBe("amal-t35@example.com");
  });

  it("resend has a 60 s cooldown and at most 5 emails per day", async () => {
    await createPatient();
    const start = new Date("2099-03-01T08:00:00Z");
    const at = (seconds) => new Date(start.getTime() + seconds * 1000);
    const email = "amal-t35@example.com";

    expect((await resendVerificationEmail({ email, now: at(0) })).sent).toBe(true);
    expect((await resendVerificationEmail({ email, now: at(59) })).sent).toBe(false);
    expect((await resendVerificationEmail({ email, now: at(60) })).sent).toBe(true);
    expect((await resendVerificationEmail({ email, now: at(120) })).sent).toBe(true);
    expect((await resendVerificationEmail({ email, now: at(180) })).sent).toBe(true);
    expect((await resendVerificationEmail({ email, now: at(240) })).sent).toBe(true);
    // Sixth in the same 24 h window.
    expect((await resendVerificationEmail({ email, now: at(3600) })).sent).toBe(false);
    // A day after the first one, a slot frees up.
    expect((await resendVerificationEmail({ email, now: at(24 * 3600 + 1) })).sent).toBe(true);
    expect(sendSpy).toHaveBeenCalledTimes(6);
  });

  it("an unverified patient can log in but cannot book", async () => {
    const user = await createPatient();
    const login = await post("/auth/login", { identifier: user.email, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.data.emailVerified).toBe(false);

    const res = fakeRes();
    await createAppointment(
      {
        body: {
          doctorId: new mongoose.Types.ObjectId().toString(),
          appointmentDate: "2099-01-05T08:00:00.000Z",
        },
        userId: user._id,
        roles: ["patient"],
        user,
      },
      res
    );
    expect(res.statusCode).toBe(403);
    expect(res.body.data.code).toBe("EMAIL_NOT_VERIFIED");
  });

  it("a verified patient passes the check; staff and admins never need it", async () => {
    const doctorId = new mongoose.Types.ObjectId().toString();
    const appointmentDate = "2099-01-05T08:00:00.000Z";
    const verified = await createPatient({
      emailVerified: true,
      consent: { version: 1, acceptedAt: new Date() },
    });
    const admin = await User.create({
      name: "Admin",
      username: "admin-t35",
      password: "hash",
      roles: ["admin"],
    });
    expect(admin.emailVerified).toBe(false);

    for (const actor of [
      { userId: verified._id, roles: ["patient"], user: verified },
      { userId: admin._id, roles: ["admin"], user: admin },
    ]) {
      await expect(
        bookAppointment({
          actor,
          doctorId,
          appointmentDate,
          patientProfileId: actor.roles.includes("admin")
            ? new mongoose.Types.ObjectId().toString()
            : undefined,
        })
      ).rejects.toMatchObject({ code: "DOCTOR_NOT_FOUND" });
    }
  });

  it("the email template escapes the link and is localized", async () => {
    const ar = renderEmailVerification({
      locale: "ar",
      link: 'https://clinic.example/verify-email?token=a"b',
      branding: { name: "Clinic" },
    });
    expect(ar.html).toContain('dir="rtl"');
    expect(ar.html).toContain("token=a&quot;b");
    expect(ar.subject).toBe("تأكيد بريدك الإلكتروني");
  });

  it("records the delivery without the token", async () => {
    vi.restoreAllMocks();
    const { createNotificationService } = require("../services/notifications/notificationService");
    const service = createNotificationService({
      emailAdapter: { send: async () => ({ providerMessageId: "m1" }) },
    });
    const result = await service.sendEmailVerification({
      to: "amal-t35@example.com",
      link: "http://localhost:5173/verify-email?token=secret-token-value",
      locale: "fr",
    });
    expect(result.status).toBe("sent");
    const delivery = await NotificationDelivery.findOne().lean();
    expect(delivery.type).toBe("email_verification");
    expect(JSON.stringify(delivery)).not.toContain("secret-token-value");
  });
});
