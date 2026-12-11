const express = require("express");
const request = require("supertest");
const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const User = require("../models/User");
const Specialty = require("../models/Specialty");
const ContactRegistry = require("../models/ContactRegistry");
const doctorRoutes = require("../routes/doctorRoutes");
const { createDoctor, updateDoctor } = require("../controller/doctorController");

const PUBLIC_KEYS = ["bio", "fullName", "id", "profilePhoto", "specialty", "status"];

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/doctor", doctorRoutes);
  return app;
};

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

const run = async (handler, req) => {
  const res = fakeRes();
  await handler(req, res, (error) => {
    throw error;
  });
  return res;
};

const expectSafe = (doctor) => {
  expect(Object.keys(doctor).sort()).toEqual(PUBLIC_KEYS);
  expect(Object.keys(doctor.specialty).sort()).toEqual(["id", "name"]);
  expect(Object.keys(doctor.profilePhoto)).toEqual(["url"]);
  expect(doctor).not.toHaveProperty("email");
  expect(doctor).not.toHaveProperty("phone");
  expect(doctor).not.toHaveProperty("patients");
};

describe("T12 safe public doctor projection", () => {
  let app;
  let cardio;
  let derma;
  let archived;
  let amal;
  let sami;
  let suspended;
  let hidden;
  let admin;

  beforeEach(async () => {
    await Doctor.syncIndexes();
    app = buildApp();
    cardio = await Specialty.create({ key: "cardio", name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" } });
    derma = await Specialty.create({ key: "derma", name: { fr: "Dermatologie", en: "Dermatology", ar: "الجلدية" } });
    archived = await Specialty.create({ key: "old", active: false, name: { fr: "Ancienne", en: "Old", ar: "قديم" } });
    amal = await Doctor.create({
      fullName: "Dr Amal",
      specialtyId: cardio._id,
      email: "amal@example.com",
      phone: "+21622123456",
      bio: "Cardiologue",
      profilePhoto: { url: "https://img.example/amal.png", publicId: "secret-id" },
    });
    sami = await Doctor.create({ fullName: "Dr Sami", specialtyId: derma._id });
    suspended = await Doctor.create({ fullName: "Dr Suspended", specialtyId: cardio._id, status: "suspended" });
    hidden = await Doctor.create({ fullName: "Dr Hidden", specialtyId: archived._id });
    admin = await User.create({
      name: "Admin",
      email: `admin-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
      roles: ["admin"],
    });
  });

  it("lists only active doctors of active specialties with a safe projection", async () => {
    const res = await request(app).get("/doctor");

    expect(res.status).toBe(200);
    const names = res.body.data.doctors.map((doctor) => doctor.fullName);
    expect(names).toEqual(["Dr Amal", "Dr Sami"]);
    res.body.data.doctors.forEach(expectSafe);
    expect(res.body.data.doctors[0]).toEqual({
      id: String(amal._id),
      fullName: "Dr Amal",
      specialty: { id: String(cardio._id), name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" } },
      bio: "Cardiologue",
      profilePhoto: { url: "https://img.example/amal.png" },
      status: "active",
    });
    expect(JSON.stringify(res.body)).not.toMatch(/amal@example\.com|22123456|secret-id/);
    expect(res.body.data.pagination).toMatchObject({ page: 1, total: 2 });
  });

  it("filters by specialtyId and paginates", async () => {
    await Doctor.create({ fullName: "Dr Zied", specialtyId: cardio._id });

    const first = await request(app).get("/doctor").query({ specialtyId: String(cardio._id), page: 1, limit: 1 });
    expect(first.body.data.doctors.map((d) => d.fullName)).toEqual(["Dr Amal"]);
    expect(first.body.data.pagination).toMatchObject({ page: 1, limit: 1, total: 2, hasNextPage: true });

    const second = await request(app).get("/doctor").query({ specialtyId: String(cardio._id), page: 2, limit: 1 });
    expect(second.body.data.doctors.map((d) => d.fullName)).toEqual(["Dr Zied"]);

    const inactive = await request(app).get("/doctor").query({ specialtyId: String(archived._id) });
    expect(inactive.body.data.doctors).toEqual([]);
  });

  it("rejects an invalid specialtyId", async () => {
    const res = await request(app).get("/doctor").query({ specialtyId: "nope" });
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
  });

  it("returns one public doctor and hides suspended or inactive-specialty doctors", async () => {
    const res = await request(app).get(`/doctor/${amal._id}`);
    expect(res.status).toBe(200);
    expectSafe(res.body.data.doctor);
    expect(res.body.data.doctor.id).toBe(String(amal._id));

    for (const doctor of [suspended, hidden]) {
      const missing = await request(app).get(`/doctor/${doctor._id}`);
      expect(missing.status).toBe(404);
      expect(missing.body.data.code).toBe("DOCTOR_NOT_FOUND");
    }
    const invalid = await request(app).get("/doctor/not-an-id");
    expect(invalid.status).toBe(400);
  });

  it("removes the legacy public routes", async () => {
    expect((await request(app).get("/doctor/getSpecialties")).status).toBe(400);
    expect((await request(app).get(`/doctor/specialty/${cardio._id}`)).status).toBe(404);
  });

  it("drops the patients field from the model", async () => {
    expect(Doctor.schema.path("patients")).toBeUndefined();
    const raw = await Doctor.findById(sami._id).lean();
    expect(raw).not.toHaveProperty("patients");
  });

  it("creates doctors without contacts and keeps contacts unique when present", async () => {
    const noContacts = await run(createDoctor, {
      userId: admin._id,
      body: { fullName: "Dr Nour", specialtyId: String(cardio._id) },
    });
    expect(noContacts.statusCode).toBe(201);
    const secondNoContacts = await run(createDoctor, {
      userId: admin._id,
      body: { fullName: "Dr Rim", specialtyId: String(cardio._id), email: "", phone: "" },
    });
    expect(secondNoContacts.statusCode).toBe(201);
    const stored = await Doctor.findById(secondNoContacts.body.data.doctor._id).lean();
    expect(stored.email ?? null).toBeNull();
    expect(stored.phone ?? null).toBeNull();

    const duplicate = await run(createDoctor, {
      userId: admin._id,
      body: { fullName: "Dr Copy", specialtyId: String(cardio._id), email: "AMAL@example.com" },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.body.data.code).toBe("DOCTOR_EMAIL_EXISTS");

    const badPhone = await run(createDoctor, {
      userId: admin._id,
      body: { fullName: "Dr Bad", specialtyId: String(cardio._id), phone: "123" },
    });
    expect(badPhone.statusCode).toBe(400);
    expect(badPhone.body.data.code).toBe("INVALID_PHONE");
  });

  it("asks for a specialty, not for 'all fields', when none is given", async () => {
    const noSpecialty = await run(createDoctor, {
      userId: admin._id,
      body: { fullName: "Dr Solo" },
    });
    expect(noSpecialty.statusCode).toBe(400);
    expect(noSpecialty.body.data.code).toBe("SPECIALTY_REQUIRED");

    const noName = await run(createDoctor, {
      userId: admin._id,
      body: { specialtyId: String(cardio._id) },
    });
    expect(noName.statusCode).toBe(400);
    expect(noName.body.data.code).toBe("ALL_FIELDS_REQUIRED");
  });

  it("clears optional contacts on update and releases them in the registry", async () => {
    const created = await run(createDoctor, {
      userId: admin._id,
      body: { fullName: "Dr Lina", specialtyId: String(cardio._id), email: "lina@example.com", phone: "22654321" },
    });
    const id = created.body.data.doctor._id;
    expect(await ContactRegistry.countDocuments({ ownerType: "Doctor", ownerId: id })).toBe(2);

    const cleared = await run(updateDoctor, {
      params: { id: String(id) },
      body: { email: "", phone: "" },
    });
    expect(cleared.statusCode).toBe(200);
    expect(await ContactRegistry.countDocuments({ ownerType: "Doctor", ownerId: id })).toBe(0);

    const reuse = await run(createDoctor, {
      userId: admin._id,
      body: { fullName: "Dr Other", specialtyId: String(cardio._id), email: "lina@example.com" },
    });
    expect(reuse.statusCode).toBe(201);
  });
});
