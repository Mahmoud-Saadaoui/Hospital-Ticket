const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/User");
const userRoutes = require("../routes/userRoutes");
const errorHandler = require("../middleware/errorHandler");

const uid = () => new mongoose.Types.ObjectId().toString();

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/users", userRoutes);
  app.use(errorHandler);
  return app;
};

describe("T13 own-profile endpoint", () => {
  let app;
  let patient;
  let token;

  beforeAll(() => {
    process.env.ACCESS_TOKEN_SECRET = "t13-test-secret";
    app = buildApp();
  });

  beforeEach(async () => {
    patient = await User.create({
      name: "Amal",
      email: `amal-${uid()}@example.com`,
      phone: "+21622123456",
      password: await bcrypt.hash("Secret123!", 4),
      roles: ["patient"],
    });
    token = jwt.sign(
      { userInfo: { id: patient.id } },
      process.env.ACCESS_TOKEN_SECRET
    );
  });

  const auth = (req) => req.set("Authorization", `Bearer ${token}`);

  it("GET /users/me returns only the caller's safe fields", async () => {
    const res = await auth(request(app).get("/users/me"));
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data.user).sort()).toEqual(
      ["email", "hasPassword", "id", "name", "phone", "roles", "username"]
    );
    expect(res.body.data.user).toMatchObject({ id: patient.id, name: "Amal" });
    // T43: a boolean only; the hash itself is never returned.
    expect(res.body.data.user.hasPassword).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$/);
  });

  it("requires authentication", async () => {
    const res = await request(app).patch("/users/me").send({ name: "X" });
    expect(res.status).toBe(401);
  });

  it("PATCH /users/me updates name and normalizes the phone", async () => {
    const res = await auth(request(app).patch("/users/me")).send({
      name: "  Amal Ben Ali ",
      phone: "0021698765432",
    });
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({
      name: "Amal Ben Ali",
      phone: "+21698765432",
    });
    const stored = await User.findById(patient._id).lean();
    expect(stored.phone).toBe("+21698765432");
    expect(stored.phoneNormalized).toBe("+21698765432");
  });

  it("accepts a local phone number with the default country", async () => {
    const res = await auth(request(app).patch("/users/me")).send({ phone: "98 765 432" });
    expect(res.status).toBe(200);
    expect(res.body.data.user.phone).toBe("+21698765432");
  });

  it.each([
    [{ email: "new@example.com" }],
    [{ password: "NewSecret123!" }],
    [{ name: "Amal", roles: ["admin"] }],
    [{ specialtyIds: ["x"] }],
    [{ profilePhoto: { url: "x" } }],
    [{}],
    [{ name: "   " }],
    [{ phone: "not-a-phone" }],
  ])("rejects %j with VALIDATION_ERROR and changes nothing", async (body) => {
    const before = await User.findById(patient._id).select("+password").lean();
    const res = await auth(request(app).patch("/users/me")).send(body);
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
    const after = await User.findById(patient._id).select("+password").lean();
    expect(after).toEqual(before);
  });

  it("removes PUT /users/:id and the photo upload route", async () => {
    const put = await auth(request(app).put(`/users/${patient.id}`)).send({ name: "X" });
    expect(put.status).toBe(404);
    const upload = await auth(request(app).post("/users/upload-user-image"));
    expect(upload.status).toBe(404);
  });
});
