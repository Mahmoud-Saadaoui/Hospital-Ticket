const request = require("supertest");
const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const { createApp } = require("../app");
const { notificationService } = require("../services/notifications/notificationService");
const { configureLogger, logger, runWithRequestContext, sanitize } = require("../utils/logger");
const { loadEnv } = require("../config/env");

const SECRET = "t47-secret-".padEnd(40, "x");
const PASSWORD = "Correct-Horse-9";
const NEW_PASSWORD = "Battery-Staple-42";
const PHONE = "+21622123456";
// 2099-01-05 is a Monday; 08:00 Africa/Tunis is 07:00Z.
const SLOT = "2099-01-05T07:00:00.000Z";

let ipCounter = 0;
const nextIp = () => `198.51.100.${++ipCounter}`;
const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

let entries;
let lines;
let restoreLogger;

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ||= SECRET;
  process.env.REFRESH_TOKEN_SECRET ||= SECRET;
});

beforeEach(() => {
  entries = [];
  lines = [];
  restoreLogger = configureLogger({
    level: "debug",
    sink: (line, _level, entry) => {
      lines.push(line);
      entries.push(entry);
    },
  });
});

afterEach(() => {
  restoreLogger();
  vi.restoreAllMocks();
});

const requestEntries = () => entries.filter((entry) => entry.msg === "request");

describe("T47 request log lines", () => {
  it("logs {reqId, method, route, status, ms} as one JSON line per request", async () => {
    const res = await request(createApp()).get("/health");
    expect(res.status).toBe(200);
    const [entry] = requestEntries();
    expect(entry).toMatchObject({
      level: "info",
      method: "GET",
      route: "/health",
      status: 200,
      reqId: res.headers["x-request-id"],
    });
    expect(typeof entry.ms).toBe("number");
    expect(entry.ms).toBeGreaterThanOrEqual(0);
    expect(JSON.parse(lines.at(-1))).toEqual(JSON.parse(JSON.stringify(entry)));
  });

  it("propagates an incoming X-Request-Id and generates one when it is missing or invalid", async () => {
    const app = createApp();
    const kept = await request(app).get("/health").set("X-Request-Id", "edge-42.abc");
    expect(kept.headers["x-request-id"]).toBe("edge-42.abc");

    const generated = await request(app).get("/health");
    expect(generated.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);

    const invalid = await request(app).get("/health").set("X-Request-Id", "x".repeat(200));
    expect(invalid.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);

    expect(requestEntries().map((entry) => entry.reqId)).toEqual([
      "edge-42.abc",
      generated.headers["x-request-id"],
      invalid.headers["x-request-id"],
    ]);
  });

  it("logs the route pattern, never the raw path, including after an error", async () => {
    const app = createApp();
    const token = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl";
    const id = new mongoose.Types.ObjectId().toString();
    const unauth = await request(app).post(`/appointment/${id}/cancel`);
    expect(unauth.status).toBe(401);
    const missing = await request(app).get(`/no-such-route/${token}`);
    expect(missing.status).toBe(404);

    const [cancel, notFound] = requestEntries();
    // verifyJWT runs before the route matches, so no route is known yet.
    expect(cancel).toMatchObject({ method: "POST", status: 401 });
    expect(notFound).toMatchObject({ method: "GET", status: 404, route: null });
    expect(lines.join("\n")).not.toContain(id);
    expect(lines.join("\n")).not.toContain(token);
  });

  it("tags application log lines written during a request with its reqId", async () => {
    await runWithRequestContext({ reqId: "ctx-1" }, async () => {
      await Promise.resolve();
      logger.warn("inside");
    });
    logger.info("outside");
    expect(entries[0]).toMatchObject({ msg: "inside", reqId: "ctx-1", level: "warn" });
    expect(entries[1]).not.toHaveProperty("reqId");
  });
});

describe("T47 redaction", () => {
  it("redacts sensitive keys, email and JWT values, and keeps only error metadata", () => {
    const error = new Error(`smtp refused for amal@example.com`);
    error.code = "EAUTH";
    expect(
      sanitize({
        password: PASSWORD,
        refreshToken: "abc",
        Authorization: "Bearer x",
        user: { email: "a@b.co", phone: PHONE, id: "u1" },
        note: "contact amal@example.com",
        jwt: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln",
        error,
        code: "EMAIL_TAKEN",
      })
    ).toEqual({
      password: "[REDACTED]",
      refreshToken: "[REDACTED]",
      Authorization: "[REDACTED]",
      user: { email: "[REDACTED]", phone: "[REDACTED]", id: "u1" },
      note: "[REDACTED]",
      jwt: "[REDACTED]",
      error: { name: "Error", code: "EAUTH", status: null },
      code: "EMAIL_TAKEN",
    });
  });

  it("rejects an unknown LOG_LEVEL at startup", () => {
    const base = { DATABASE_URI: "mongodb://x", ACCESS_TOKEN_SECRET: SECRET, REFRESH_TOKEN_SECRET: SECRET };
    expect(() => loadEnv({ ...base, LOG_LEVEL: "info" })).not.toThrow();
    expect(() => loadEnv({ ...base, LOG_LEVEL: "verbose" })).toThrow(/LOG_LEVEL must be one of/);
  });
});

describe("T47 login, booking and reset never log secrets or contact data", () => {
  it("captures every log line of the flow and finds no password, token, email or phone", async () => {
    const consoleSpies = ["log", "info", "warn", "error", "debug"].map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {})
    );
    const email = `amal-${uid()}@example.com`;
    // Email failures are logged: make them carry the address in their message.
    vi.spyOn(notificationService, "sendEmailVerification").mockRejectedValue(
      Object.assign(new Error(`smtp refused ${email}`), { code: "EAUTH" })
    );
    let resetLink;
    vi.spyOn(notificationService, "sendPasswordReset").mockImplementation(async ({ link }) => {
      resetLink = link;
      return { status: "sent" };
    });
    vi.spyOn(notificationService, "sendAppointmentConfirmation").mockRejectedValue(
      new Error(`could not send to ${email}`)
    );

    const specialty = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });
    const doctor = await Doctor.create({
      fullName: "Dr Logs",
      specialtyId: specialty._id,
      weeklySchedule: [{ weekday: 1, start: "08:00", end: "12:00" }],
    });

    const app = createApp({ trustProxy: 1 });
    const post = (path, body) => request(app).post(path).set("X-Forwarded-For", nextIp()).send(body);

    const registered = await post("/auth/register", {
      name: "Amal Patient",
      email,
      phone: PHONE,
      password: PASSWORD,
      acceptPrivacy: true,
    });
    expect(registered.status).toBe(200);
    await User.updateOne({ email }, { emailVerified: true });

    const badLogin = await post("/auth/login", { identifier: email, password: `${PASSWORD}x` });
    expect(badLogin.status).toBe(401);
    const loggedIn = await post("/auth/login", { identifier: email, password: PASSWORD });
    expect(loggedIn.status).toBe(200);
    const { accessToken } = loggedIn.body.data;
    const refreshCookie = loggedIn.headers["set-cookie"].join(";");

    const forged = await request(app)
      .post("/appointment/new")
      .set("Authorization", "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.Zm9yZ2Vk")
      .send({});
    expect(forged.status).toBe(403);
    const booked = await request(app)
      .post("/appointment/new")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ doctorId: String(doctor._id), appointmentDate: SLOT });
    expect(booked.status).toBe(201);

    const forgot = await post("/auth/password/forgot", { identifier: email });
    expect(forgot.status).toBe(200);
    await vi.waitFor(() => expect(resetLink).toBeTruthy());
    const resetToken = new URL(resetLink).searchParams.get("token");
    const reset = await post("/auth/password/reset", { token: resetToken, password: NEW_PASSWORD });
    expect(reset.status).toBe(200);

    // The flow did log: one line per request plus the failed emails.
    expect(requestEntries()).toHaveLength(7);
    expect(requestEntries().map((entry) => entry.route)).toEqual([
      "/auth/register",
      "/auth/login",
      "/auth/login",
      null,
      "/appointment/new",
      "/auth/password/forgot",
      "/auth/password/reset",
    ]);
    expect(entries.some((entry) => entry.msg === "verification email failed")).toBe(true);

    const logged = [
      ...lines,
      ...consoleSpies.flatMap((spy) => spy.mock.calls).map((call) => JSON.stringify(call)),
    ].join("\n");
    const forbidden = [
      PASSWORD,
      NEW_PASSWORD,
      email,
      PHONE,
      PHONE.slice(4),
      accessToken,
      resetToken,
      ...refreshCookie.match(/[A-Za-z0-9_-]{32,}/g),
    ];
    for (const value of forbidden) {
      expect(logged).not.toContain(value);
    }
    expect(logged).not.toMatch(/@example\.com/);
  });
});
