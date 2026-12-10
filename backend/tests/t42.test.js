const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const ClinicConfig = require("../models/ClinicConfig");
const { createApp } = require("../app");
const { setGoogleTokenVerifier } = require("../services/googleAuthService");
const { bookAppointment } = require("../services/bookingService");
const { DEFAULT_PRIVACY_POLICY } = require("../config/privacyPolicy");

const SECRET = "t42-secret-".padEnd(40, "x");
const PASSWORD = "Correct-Horse-9";
const CLIENT_ID = "t42-client.apps.googleusercontent.com";
let ipCounter = 0;
const nextIp = () => `203.0.113.${++ipCounter}`;
const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

const post = (path, body) =>
  request(createApp({ trustProxy: 1 })).post(path).set("X-Forwarded-For", nextIp()).send(body);

const registerBody = (overrides = {}) => ({
  name: "Amal Patient",
  email: `amal-${uid()}@example.com`,
  phone: "+21622123456",
  password: PASSWORD,
  ...overrides,
});

const createUser = async (roles, overrides = {}) =>
  User.create({
    name: "User",
    password: await bcrypt.hash(PASSWORD, 4),
    roles,
    ...(roles.includes("patient")
      ? { email: `p-${uid()}@example.com`, emailVerified: true }
      : { username: `u-${uid()}` }),
    ...overrides,
  });

const as = (user) => {
  const app = createApp();
  const token = jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);
  const auth = (req) => req.set("Authorization", `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
    patch: (url, body) => auth(request(app).patch(url)).send(body),
  };
};

// Any doctor id: the consent check runs before the doctor lookup, so passing
// it shows up as DOCTOR_NOT_FOUND.
const tryBooking = (user) =>
  bookAppointment({
    actor: { userId: user._id, roles: ["patient"], user },
    doctorId: new mongoose.Types.ObjectId().toString(),
    appointmentDate: "2099-01-05T08:00:00.000Z",
  });

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ||= SECRET;
  process.env.REFRESH_TOKEN_SECRET ||= SECRET;
});

describe("T42 consent at registration", () => {
  it("refuses a registration without acceptPrivacy: true", async () => {
    for (const acceptPrivacy of [undefined, false, "true", 1]) {
      const res = await post("/auth/register", registerBody({ acceptPrivacy }));
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe("CONSENT_REQUIRED");
    }
    expect(await User.countDocuments()).toBe(0);
  });

  it("stores the current policy version and the acceptance time", async () => {
    await ClinicConfig.create({ singletonKey: "default", privacyPolicy: { version: 3 } });
    const before = Date.now();
    const res = await post("/auth/register", registerBody({ acceptPrivacy: true }));
    expect(res.status).toBe(200);
    expect(res.body.data.consentVersion).toBe(3);
    const user = await User.findById(res.body.data.id).lean();
    expect(user.consent.version).toBe(3);
    expect(user.consent.acceptedAt.getTime()).toBeGreaterThanOrEqual(before);
  });
});

describe("T42 consent at Google signup", () => {
  const credential = (sub, email) =>
    JSON.stringify({
      iss: "https://accounts.google.com",
      aud: CLIENT_ID,
      sub,
      email,
      email_verified: true,
      name: "Nour",
    });
  const previousClientId = process.env.GOOGLE_CLIENT_ID;

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    setGoogleTokenVerifier(async ({ credential: raw }) => JSON.parse(raw));
  });

  afterEach(() => {
    setGoogleTokenVerifier();
    if (previousClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousClientId;
  });

  it("requires acceptPrivacy to create an account, not to sign back in", async () => {
    const refused = await post("/auth/google", { credential: credential("g-1", "nour@example.com") });
    expect(refused.status).toBe(400);
    expect(refused.body.data.code).toBe("CONSENT_REQUIRED");
    expect(await User.countDocuments()).toBe(0);

    const created = await post("/auth/google", {
      credential: credential("g-1", "nour@example.com"),
      acceptPrivacy: true,
    });
    expect(created.status).toBe(200);
    expect(created.body.data).toMatchObject({ created: true, consentVersion: 1 });
    const user = await User.findOne({ email: "nour@example.com" }).lean();
    expect(user.consent.version).toBe(1);
    expect(user.consent.acceptedAt).toBeInstanceOf(Date);

    const again = await post("/auth/google", { credential: credential("g-1", "nour@example.com") });
    expect(again.status).toBe(200);
    expect(again.body.data.created).toBe(false);
  });
});

describe("T42 privacy policy settings", () => {
  it("ships a default template for fr, en and ar in the public clinic data", async () => {
    const res = await request(createApp()).get("/clinic/public");
    expect(res.status).toBe(200);
    const { privacyPolicy } = res.body.data.clinic;
    expect(privacyPolicy.version).toBe(1);
    for (const locale of ["fr", "en", "ar"]) {
      expect(privacyPolicy[locale]).toBe(DEFAULT_PRIVACY_POLICY[locale]);
      expect(privacyPolicy[locale].length).toBeGreaterThan(200);
    }
  });

  it("lets an admin edit the text and raise the version, never lower it", async () => {
    const admin = as(await createUser(["admin"]));
    const updated = await admin.patch("/clinic/settings", {
      name: { fr: "Clinique" },
      privacyPolicy: { fr: "Nouvelle politique", version: 2 },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.settings.privacyPolicy).toMatchObject({
      fr: "Nouvelle politique",
      en: DEFAULT_PRIVACY_POLICY.en,
      version: 2,
    });
    const publicRes = await request(createApp()).get("/clinic/public");
    expect(publicRes.body.data.clinic.privacyPolicy).toMatchObject({ fr: "Nouvelle politique", version: 2 });

    const lowered = await admin.patch("/clinic/settings", { privacyPolicy: { version: 1 } });
    expect(lowered.status).toBe(400);
    expect(lowered.body.data.code).toBe("VALIDATION_ERROR");
    expect(lowered.body.data.errors).toEqual([
      expect.objectContaining({ field: "privacyPolicy.version" }),
    ]);

    const tooLong = await admin.patch("/clinic/settings", { privacyPolicy: { ar: "x".repeat(20001) } });
    expect(tooLong.status).toBe(400);
  });

  it("refuses the policy edit to staff and patients", async () => {
    for (const roles of [["staff"], ["patient"]]) {
      const res = await as(await createUser(roles)).patch("/clinic/settings", {
        privacyPolicy: { version: 5 },
      });
      expect(res.status).toBe(403);
    }
    const config = await ClinicConfig.findOne().lean();
    expect(config?.privacyPolicy?.version ?? 1).toBe(1);
  });
});

describe("T42 re-accepting a raised version before booking", () => {
  it("blocks booking until the patient accepts the current version", async () => {
    const patient = await createUser(["patient"], {
      consent: { version: 1, acceptedAt: new Date("2026-01-01") },
    });
    await expect(tryBooking(patient)).rejects.toMatchObject({ code: "DOCTOR_NOT_FOUND" });

    await ClinicConfig.create({ singletonKey: "default", privacyPolicy: { version: 2 } });
    await expect(tryBooking(await User.findById(patient._id))).rejects.toMatchObject({
      status: 403,
      code: "CONSENT_REQUIRED",
    });

    const client = as(patient);
    const stale = await client.post("/users/me/consent", { version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.data.code).toBe("POLICY_VERSION_CHANGED");
    const invalid = await client.post("/users/me/consent", { version: "2" });
    expect(invalid.status).toBe(400);

    const accepted = await client.post("/users/me/consent", { version: 2 });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.consent.version).toBe(2);
    await expect(tryBooking(await User.findById(patient._id))).rejects.toMatchObject({
      code: "DOCTOR_NOT_FOUND",
    });
  });

  it("treats a patient with no consent record as not accepted; staff never need one", async () => {
    const patient = await createUser(["patient"]);
    await expect(tryBooking(patient)).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });

    const staff = await createUser(["admin"]);
    await expect(
      bookAppointment({
        actor: { userId: staff._id, roles: ["admin"], user: staff },
        doctorId: new mongoose.Types.ObjectId().toString(),
        appointmentDate: "2099-01-05T08:00:00.000Z",
        patientProfileId: new mongoose.Types.ObjectId().toString(),
      })
    ).rejects.toMatchObject({ code: "DOCTOR_NOT_FOUND" });
  });

  it("requires a login to accept", async () => {
    const res = await request(createApp()).post("/users/me/consent").send({ version: 1 });
    expect(res.status).toBe(401);
  });
});
