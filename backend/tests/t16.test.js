const request = require("supertest");
const bcrypt = require("bcrypt");
const User = require("../models/User");
const { createApp } = require("../app");
const { EnvError, loadEnv, loadEnvOrExit } = require("../config/env");
const { csrfCookieOptions } = require("../middleware/csrfProtection");

const SECRET = "x".repeat(40);
const base = {
  DATABASE_URI: "mongodb://db.internal:27017/clinic?replicaSet=rs0",
  ACCESS_TOKEN_SECRET: SECRET,
};

describe("T16 env validation", () => {
  it("returns typed defaults for a minimal development env", () => {
    const config = loadEnv(base);
    expect(config).toMatchObject({
      isProduction: false,
      port: 5000,
      trustProxy: 1,
      runJobs: false,
      appOrigins: ["http://localhost:5173"],
    });
  });

  it("lists every missing variable without printing any value", () => {
    const source = { NODE_ENV: "production", PORT: "abc", ACCESS_TOKEN_SECRET: "short-secret-value" };
    let error;
    try {
      loadEnv(source);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(EnvError);
    expect(error.message).toContain("DATABASE_URI is required");
    expect(error.message).toContain("APP_ORIGIN is required in production");
    expect(error.message).toContain("PORT must be");
    expect(error.message).toContain("ACCESS_TOKEN_SECRET must be at least 32");
    expect(error.message).not.toContain("short-secret-value");
    expect(error.message).not.toContain("abc");
  });

  it("rejects an invalid APP_ORIGIN and a partial optional group", () => {
    expect(() => loadEnv({ ...base, APP_ORIGIN: "https://clinic.example/app" })).toThrow(
      /APP_ORIGIN must be/
    );
    expect(() => loadEnv({ ...base, CLOUDINARY_CLOUD_NAME: "demo" })).toThrow(
      /CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET must be set together/
    );
  });

  it("parses a production env with an origin list", () => {
    const config = loadEnv({
      ...base,
      NODE_ENV: "production",
      APP_ORIGIN: "https://rdv.clinic.example, https://www.clinic.example/",
      RUN_JOBS: "true",
      PORT: "8080",
    });
    expect(config.appOrigins).toEqual(["https://rdv.clinic.example", "https://www.clinic.example"]);
    expect(config).toMatchObject({ isProduction: true, runJobs: true, port: 8080 });
  });

  it("loadEnvOrExit exits with code 1 and logs names only", () => {
    const logged = [];
    const exit = vi.fn();
    loadEnvOrExit({
      source: { ACCESS_TOKEN_SECRET: "do-not-print-me" },
      logger: { error: (msg) => logged.push(msg) },
      exit,
    });
    expect(exit).toHaveBeenCalledWith(1);
    expect(logged.join("\n")).toContain("DATABASE_URI is required");
    expect(logged.join("\n")).not.toContain("do-not-print-me");
  });
});

describe("T16 app wiring", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.ACCESS_TOKEN_SECRET = SECRET;
    process.env.APP_ORIGIN = "https://rdv.clinic.example";
    delete process.env.NODE_ENV;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("CORS allows only APP_ORIGIN", async () => {
    const app = createApp();
    const allowed = await request(app).get("/health").set("Origin", "https://rdv.clinic.example");
    expect(allowed.headers["access-control-allow-origin"]).toBe("https://rdv.clinic.example");
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");

    const foreign = await request(app).get("/health").set("Origin", "http://localhost:5173");
    expect(foreign.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("/health is live and /health/ready pings the database", async () => {
    const live = await request(createApp()).get("/health");
    expect(live.status).toBe(200);
    expect(live.body.data.status).toBe("ok");

    const ready = await request(createApp()).get("/health/ready");
    expect(ready.status).toBe(200);
    expect(ready.body.data.status).toBe("ready");
  });

  it("/health/ready returns 503 when the database is down", async () => {
    const app = createApp({ checkDatabase: async () => false });
    const res = await request(app).get("/health/ready");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: "fail",
      data: { title: "Service unavailable", code: "SERVICE_UNAVAILABLE" },
    });
  });

  it("trusts the configured number of proxy hops", () => {
    expect(createApp({ trustProxy: 1 }).get("trust proxy")).toBe(1);
  });

  const loginCookie = async () => {
    await User.create({
      name: "Amal",
      email: "amal-t16@example.com",
      phone: "+21622123456",
      password: await bcrypt.hash("Secret123!", 4),
      roles: ["patient"],
    });
    const res = await request(createApp())
      .post("/auth/login")
      .send({ email: "amal-t16@example.com", password: "Secret123!" });
    expect(res.status).toBe(200);
    return res.headers["set-cookie"].find((c) => c.startsWith("jwt="));
  };

  it("refresh cookie is HttpOnly; SameSite=Lax; Path=/api/auth and not Secure in development", async () => {
    const cookie = await loginCookie();
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; SameSite=Lax/);
    expect(cookie).toMatch(/; Path=\/api\/auth/);
    expect(cookie).not.toMatch(/; Secure/);
  });

  it("refresh and CSRF cookies are Secure in production", async () => {
    process.env.NODE_ENV = "production";
    const cookie = await loginCookie();
    expect(cookie).toMatch(/; Secure/);
    expect(cookie).toMatch(/; SameSite=Lax/);
    expect(csrfCookieOptions()).toMatchObject({
      secure: true,
      sameSite: "lax",
      path: "/api/auth",
      httpOnly: false,
    });
  });
});
