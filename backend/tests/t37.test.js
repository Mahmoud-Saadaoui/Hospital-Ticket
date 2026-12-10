const request = require("supertest");
const bcrypt = require("bcrypt");
const User = require("../models/User");
const AuthIdentity = require("../models/AuthIdentity");
const PatientProfile = require("../models/PatientProfile");
const RefreshSession = require("../models/RefreshSession");
const { createApp } = require("../app");
const { setGoogleTokenVerifier } = require("../services/googleAuthService");
const { changeUserPassword } = require("../services/passwordService");

const CLIENT_ID = "t37-client.apps.googleusercontent.com";
const PASSWORD = "Correct-Horse-9";
let ipCounter = 0;
const nextIp = () => `198.51.100.${++ipCounter}`;
const app = () => createApp({ trustProxy: 1 });
const post = (path, body) =>
  request(app()).post(path).set("X-Forwarded-For", nextIp()).send(body);

// The mocked verifier stands in for the signature check: the credential is a
// JSON payload, and the service must still check audience, issuer and email.
const claims = (overrides = {}) => ({
  iss: "https://accounts.google.com",
  aud: CLIENT_ID,
  sub: "google-sub-1",
  email: "Nour.T37@Example.com",
  email_verified: true,
  name: "Nour Ben Ali",
  ...overrides,
});
const credential = (overrides) => JSON.stringify(claims(overrides));
// acceptPrivacy is required only when the sign-in creates the account (T42).
const googleLogin = (overrides) =>
  post("/auth/google", { credential: credential(overrides), acceptPrivacy: true });

const createUser = async (overrides = {}) =>
  User.create({
    name: "Existing",
    email: "nour.t37@example.com",
    password: await bcrypt.hash(PASSWORD, 4),
    roles: ["patient"],
    emailVerified: true,
    ...overrides,
  });

describe("T37 Google login", () => {
  let verifierCalls;
  const previousClientId = process.env.GOOGLE_CLIENT_ID;

  beforeAll(() => {
    process.env.ACCESS_TOKEN_SECRET ||= "t37-secret-".padEnd(40, "x");
  });

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    verifierCalls = [];
    setGoogleTokenVerifier(async ({ credential: raw, audience }) => {
      verifierCalls.push({ audience });
      if (raw === "bad-signature") throw new Error("Invalid token signature");
      return JSON.parse(raw);
    });
  });

  afterEach(() => {
    setGoogleTokenVerifier();
    if (previousClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousClientId;
  });

  it("creates a verified patient with a profile, a linked identity and a session", async () => {
    const res = await googleLogin();
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      created: true,
      email: "nour.t37@example.com",
      name: "Nour Ben Ali",
      roles: ["patient"],
      emailVerified: true,
    });
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(res.headers["set-cookie"].join(";")).toMatch(/refresh|jwt/i);
    expect(verifierCalls).toEqual([{ audience: CLIENT_ID }]);

    const user = await User.findOne({ email: "nour.t37@example.com" }).select("+password");
    expect(user.password).toBeUndefined();
    expect(user.emailVerified).toBe(true);
    const profile = await PatientProfile.findById(user.patientProfileId);
    expect(String(profile.userId)).toBe(String(user._id));
    const identity = await AuthIdentity.findOne({ provider: "google", providerUserId: "google-sub-1" });
    expect(String(identity.userId)).toBe(String(user._id));
    expect(identity.emailAtLink).toBe("nour.t37@example.com");
    expect(await RefreshSession.countDocuments({ userId: user._id })).toBe(1);
  });

  it("signs the same Google account back in without creating a second user", async () => {
    const first = await googleLogin();
    const second = await googleLogin({ email: "renamed@example.com" });
    expect(second.status).toBe(200);
    expect(second.body.data.created).toBe(false);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(await User.countDocuments()).toBe(1);
  });

  it("links the identity to an existing verified patient with the same email", async () => {
    const user = await createUser();
    const res = await googleLogin();
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ created: false, id: user.id });
    expect(await AuthIdentity.countDocuments({ userId: user._id })).toBe(1);
    expect(await User.countDocuments()).toBe(1);
  });

  it("refuses to link an existing unverified email (ACCOUNT_LINK_REQUIRED)", async () => {
    const user = await createUser({ emailVerified: false });
    const res = await googleLogin();
    expect(res.status).toBe(409);
    expect(res.body.data.code).toBe("ACCOUNT_LINK_REQUIRED");
    expect(await AuthIdentity.countDocuments()).toBe(0);
    expect(await RefreshSession.countDocuments({ userId: user._id })).toBe(0);
  });

  it.each([
    ["staff", { username: "desk.t37", roles: ["staff"] }],
    ["admin", { username: "admin.t37", roles: ["admin"] }],
  ])("never signs a %s in, by email or by an existing link", async (_role, overrides) => {
    const user = await createUser(overrides);
    const res = await googleLogin();
    expect(res.status).toBe(403);
    expect(res.body.data.code).toBe("GOOGLE_LOGIN_NOT_ALLOWED");
    expect(await AuthIdentity.countDocuments()).toBe(0);

    // Even a link written directly to the database is refused.
    await AuthIdentity.create({ provider: "google", providerUserId: "google-sub-1", userId: user._id });
    const linked = await googleLogin({ email: "other@example.com" });
    expect(linked.status).toBe(403);
    expect(linked.body.data.code).toBe("GOOGLE_LOGIN_NOT_ALLOWED");
    expect(await RefreshSession.countDocuments({ userId: user._id })).toBe(0);
  });

  it("refuses an inactive patient", async () => {
    await createUser({ isActive: false });
    const res = await googleLogin();
    expect(res.status).toBe(403);
    expect(res.body.data.code).toBe("ACCOUNT_INACTIVE");
  });

  it.each([
    ["a foreign audience", { aud: "someone-else.apps.googleusercontent.com" }],
    ["a foreign issuer", { iss: "https://evil.example.com" }],
    ["an unverified Google email", { email_verified: false }],
    ["a string email_verified", { email_verified: "true" }],
    ["no subject", { sub: undefined }],
    ["no email", { email: undefined }],
  ])("rejects a token with %s", async (_label, overrides) => {
    const res = await googleLogin(overrides);
    expect(res.status).toBe(401);
    expect(res.body.data.code).toBe("GOOGLE_TOKEN_INVALID");
    expect(await User.countDocuments()).toBe(0);
  });

  it("rejects a token the verifier refuses, a missing credential, and an injected object", async () => {
    const bad = await post("/auth/google", { credential: "bad-signature" });
    expect(bad.status).toBe(401);
    expect(bad.body.data.code).toBe("GOOGLE_TOKEN_INVALID");

    const missing = await post("/auth/google", {});
    expect(missing.status).toBe(401);
    expect(missing.body.data.code).toBe("GOOGLE_TOKEN_INVALID");

    const injected = await post("/auth/google", { credential: { $gt: "" } });
    expect(injected.status).toBe(400);
    expect(injected.body.data.code).toBe("VALIDATION_ERROR");
  });

  it("answers 503 GOOGLE_LOGIN_DISABLED without a client ID, and the public endpoint says so", async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    const res = await googleLogin();
    expect(res.status).toBe(503);
    expect(res.body.data.code).toBe("GOOGLE_LOGIN_DISABLED");
    expect(verifierCalls).toHaveLength(0);
    const pub = await request(app()).get("/clinic/public");
    expect(pub.body.data.clinic.googleClientId).toBeNull();

    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    const enabled = await request(app()).get("/clinic/public");
    expect(enabled.body.data.clinic.googleClientId).toBe(CLIENT_ID);
  });

  it("a Google-only patient cannot log in with a password nor change one (PASSWORD_NOT_SET)", async () => {
    const res = await googleLogin();
    const login = await post("/auth/login", { identifier: "nour.t37@example.com", password: PASSWORD });
    expect(login.status).toBe(401);
    expect(login.body.data.code).toBe("INVALID_CREDENTIALS");

    await expect(changeUserPassword(res.body.data.id, PASSWORD, "Battery-Staple-42"))
      .rejects.toMatchObject({ code: "PASSWORD_NOT_SET" });
  });

  it("still requires a password for staff and admin accounts", async () => {
    await expect(
      User.create({ name: "Desk", username: "desk.nopass", roles: ["staff"] })
    ).rejects.toThrow(/password/);
  });
});
