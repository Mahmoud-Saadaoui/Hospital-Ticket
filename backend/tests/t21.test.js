const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const Appointment = require("../models/Appointment");
const PatientProfile = require("../models/PatientProfile");
const ClinicConfig = require("../models/ClinicConfig");
const { resolveUserScope } = require("../services/scopeService");
const { getWorkspace } = require("../controller/workspaceController");
const { createApp } = require("../app");

const PASSWORD = "Correct-Horse-9";
const SECRET = "x".repeat(40);
const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

const makeSpecialty = (key) =>
  Specialty.create({
    key: `${key}-${uid()}`,
    name: { fr: key, en: key, ar: key },
  });

const adminToken = async () => {
  const admin = await User.create({
    name: "Admin",
    username: `admin-${uid()}`,
    password: await bcrypt.hash(PASSWORD, 4),
    roles: ["admin"],
  });
  return jwt.sign({ userInfo: { id: admin._id } }, process.env.ACCESS_TOKEN_SECRET);
};

const asAdmin = async (method, path, body) =>
  request(createApp())[method](path)
    .set("Authorization", `Bearer ${await adminToken()}`)
    .send(body);

const staffBody = (overrides = {}) => ({
  name: "Reception",
  username: `desk.${uid()}`,
  password: PASSWORD,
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

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

describe("T21 all-specialties staff", () => {
  let cardio;
  let derma;

  beforeEach(async () => {
    await ClinicConfig.updateOne(
      { singletonKey: "default" },
      { $set: { specialtyMode: "multi" } },
      { upsert: true }
    );
    cardio = await makeSpecialty("cardio");
    derma = await makeSpecialty("derma");
  });

  describe("scope", () => {
    it("lets flagged staff pass every scope check in multi mode", async () => {
      const scope = await resolveUserScope({ roles: ["staff"], specialtyIds: [], allSpecialties: true });
      expect(scope.allSpecialties).toBe(true);
      expect(scope.canAccessSpecialty(cardio._id)).toBe(true);
      expect(scope.canAccessSpecialty(new mongoose.Types.ObjectId())).toBe(true);
    });

    it("keeps unflagged staff limited to their specialties", async () => {
      const scope = await resolveUserScope({
        roles: ["staff"],
        specialtyIds: [cardio._id],
        allSpecialties: false,
      });
      expect(scope.allSpecialties).toBe(false);
      expect(scope.canAccessSpecialty(cardio._id)).toBe(true);
      expect(scope.canAccessSpecialty(derma._id)).toBe(false);
    });

    it("ignores the flag on a patient", async () => {
      const scope = await resolveUserScope({ roles: ["patient"], allSpecialties: true });
      expect(scope.allSpecialties).toBe(false);
    });

    it("shows a flagged staff member every specialty in the workspace", async () => {
      const doctor = (specialty, index) =>
        Doctor.create({
          fullName: `Dr ${specialty.key}`,
          specialtyId: specialty._id,
          email: `dr-${uid()}@example.com`,
          phone: `+2165500011${index}`,
        });
      const patient = await PatientProfile.create({
        firstName: "Karim",
        lastName: "Ben Ali",
        phone: "+21622123456",
      });
      for (const [index, specialty] of [cardio, derma].entries()) {
        const doc = await doctor(specialty, index);
        await Appointment.create({
          barcodeToken: `TOKEN-${uid()}`,
          doctorId: doc._id,
          specialtyId: specialty._id,
          patientProfileId: patient._id,
          appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
        });
      }
      const reception = await User.create({
        name: "Desk",
        username: `desk-${uid()}`,
        password: "x",
        roles: ["staff"],
        allSpecialties: true,
      });
      const res = fakeRes();
      await getWorkspace({ user: reception, query: {} }, res, (error) => {
        throw error;
      });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.items).toHaveLength(2);
    });
  });

  describe("staff API", () => {
    it("creates flagged staff without specialties in multi mode", async () => {
      const res = await asAdmin("post", "/users/staff", staffBody({ allSpecialties: true }));
      expect(res.status).toBe(201);
      expect(res.body.data.staff.allSpecialties).toBe(true);
      expect(res.body.data.staff.specialtyIds).toEqual([]);
    });

    it("drops any specialty list sent with the flag", async () => {
      const res = await asAdmin(
        "post",
        "/users/staff",
        staffBody({ allSpecialties: true, specialtyIds: [String(cardio._id)] })
      );
      expect(res.status).toBe(201);
      expect(res.body.data.staff.specialtyIds).toEqual([]);
    });

    it("still requires specialties without the flag", async () => {
      const res = await asAdmin("post", "/users/staff", staffBody({ specialtyIds: [] }));
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe("SCOPE_REQUIRED");
    });

    it("rejects a non-boolean flag", async () => {
      const res = await asAdmin("post", "/users/staff", staffBody({ allSpecialties: "yes" }));
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe("VALIDATION_ERROR");
    });

    it("toggles the flag on update", async () => {
      const created = await asAdmin(
        "post",
        "/users/staff",
        staffBody({ specialtyIds: [String(cardio._id)] })
      );
      const id = created.body.data.staff._id;

      const on = await asAdmin("patch", `/users/staff/${id}`, { allSpecialties: true });
      expect(on.status).toBe(200);
      expect(on.body.data.staff.allSpecialties).toBe(true);
      expect(on.body.data.staff.specialtyIds).toEqual([]);

      const keep = await asAdmin("patch", `/users/staff/${id}`, { name: "Desk 2" });
      expect(keep.status).toBe(200);
      expect(keep.body.data.staff.allSpecialties).toBe(true);

      const offEmpty = await asAdmin("patch", `/users/staff/${id}`, { allSpecialties: false });
      expect(offEmpty.status).toBe(400);
      expect(offEmpty.body.data.code).toBe("SCOPE_REQUIRED");

      const off = await asAdmin("patch", `/users/staff/${id}`, {
        allSpecialties: false,
        specialtyIds: [String(derma._id)],
      });
      expect(off.status).toBe(200);
      expect(off.body.data.staff.allSpecialties).toBe(false);
      expect(off.body.data.staff.specialtyIds.map(String)).toEqual([String(derma._id)]);
    });
  });
});
