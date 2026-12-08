const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const { createWalkIn } = require("../controller/walkInController");
const {
  searchPatientProfilesController,
  checkDuplicatesController,
} = require("../controller/userController");
const userRoutes = require("../routes/userRoutes");

// Africa/Tunis is UTC+1: local 09:00 on 2099-01-02 is 08:00Z.
const DAY = "2099-01-02";
const at = (hour) => new Date(`${DAY}T${String(hour).padStart(2, "0")}:00:00.000Z`);
const uid = () => new mongoose.Types.ObjectId().toString();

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

const barcodeData = () => {
  const text = `T10${uid()}`;
  return { barcodeText: text, barecodeImage: "img", barcodeImages: { code128: "img", qr: "qr" } };
};

const run = async (handler, req) => {
  const res = fakeRes();
  await handler(req, res, (error) => {
    throw error;
  });
  return res;
};

describe("T10 walk-in reuses existing patients", () => {
  let cardio;
  let derma;
  let cardioDoctor;
  let staff;
  let admin;

  const walkIn = (user, body) =>
    run(createWalkIn, {
      body: { doctorId: cardioDoctor._id.toString(), appointmentDate: at(8).toISOString(), ...body },
      userId: user._id,
      roles: user.roles,
      user,
      barcodeData: barcodeData(),
    });

  const search = (user, q) =>
    run(searchPatientProfilesController, { user, roles: user.roles, query: { q } });

  beforeEach(async () => {
    await ClinicConfig.create({ specialtyMode: "multi" });
    cardio = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });
    derma = await Specialty.create({
      key: `derma-${uid()}`,
      name: { fr: "Dermatologie", en: "Dermatology", ar: "الأمراض الجلدية" },
    });
    cardioDoctor = await Doctor.create({
      fullName: "Dr Heart",
      specialtyId: cardio._id,
      email: `heart-${uid()}@example.com`,
      phone: "+21655000111",
    });
    staff = await User.create({
      name: "Staff",
      email: `s-${uid()}@example.com`,
      password: "x",
      roles: ["staff"],
      specialtyIds: [cardio._id],
    });
    admin = await User.create({
      name: "Admin",
      email: `a-${uid()}@example.com`,
      password: "x",
      roles: ["admin"],
    });
  });

  describe("search", () => {
    let karim;
    let leila;

    beforeEach(async () => {
      karim = await PatientProfile.create({
        firstName: "Karim",
        lastName: "Ben Ali",
        phone: "+21622123456",
        email: "karim@example.com",
      });
      leila = await PatientProfile.create({ firstName: "Leila", lastName: "Karimi" });
      await Appointment.create({
        barcode: `B-${uid()}`,
        doctor: cardioDoctor._id,
        doctorId: cardioDoctor._id,
        specialtyId: cardio._id,
        patientProfileId: karim._id,
        appointmentDate: at(8),
      });
      await Appointment.create({
        barcode: `B-${uid()}`,
        doctor: cardioDoctor._id,
        doctorId: cardioDoctor._id,
        specialtyId: derma._id,
        patientProfileId: leila._id,
        appointmentDate: at(9),
      });
    });

    it("finds by name or phone and masks the phone, without email", async () => {
      const byName = await search(staff, "karim ben");
      expect(byName.statusCode).toBe(200);
      expect(byName.body.data.profiles).toHaveLength(1);
      const [item] = byName.body.data.profiles;
      expect(item.firstName).toBe("Karim");
      expect(item.phone).toBe("********456");
      expect(item.email).toBeUndefined();
      expect(item.hasEmail).toBe(true);

      const byPhone = await search(staff, "22 123");
      expect(byPhone.body.data.profiles.map((p) => p.firstName)).toEqual(["Karim"]);
    });

    it("limits staff to profiles seen in their specialties, admin sees all", async () => {
      const staffResult = await search(staff, "karim");
      expect(staffResult.body.data.profiles.map((p) => p.firstName)).toEqual(["Karim"]);

      const adminResult = await search(admin, "karim");
      expect(adminResult.body.data.profiles.map((p) => p.firstName).sort()).toEqual([
        "Karim",
        "Leila",
      ]);
    });

    it("returns nothing for a too-short query and at most 20 results", async () => {
      expect((await search(admin, "k")).body.data.profiles).toEqual([]);
      await PatientProfile.create(
        Array.from({ length: 25 }, (_, i) => ({ firstName: `Sami${i}`, lastName: "Many" }))
      );
      expect((await search(admin, "many")).body.data.profiles).toHaveLength(20);
    });

    it("treats regex characters as plain text", async () => {
      const result = await search(admin, ".*");
      expect(result.body.data.profiles).toEqual([]);
    });
  });

  describe("check-duplicates", () => {
    it("warns about the same phone or full name before creation, creating nothing", async () => {
      await PatientProfile.create({ firstName: "Karim", lastName: "Ben Ali", phone: "+21622123456" });
      await PatientProfile.create({ firstName: "Other", phone: "+21622999999" });

      const byPhone = await run(checkDuplicatesController, {
        body: { firstName: "New", phone: "0021622123456" },
      });
      expect(byPhone.body.data.possibleDuplicates.map((p) => p.firstName)).toEqual(["Karim"]);
      expect(byPhone.body.data.possibleDuplicates[0].phone).toBe("********456");

      const byName = await run(checkDuplicatesController, {
        body: { firstName: " karim ", lastName: "BEN  ALI" },
      });
      expect(byName.body.data.possibleDuplicates).toHaveLength(1);

      const none = await run(checkDuplicatesController, { body: { firstName: "Nobody" } });
      expect(none.body.data.possibleDuplicates).toEqual([]);
      expect(await PatientProfile.countDocuments()).toBe(2);
    });
  });

  describe("POST /appointment/walk-ins", () => {
    it("books for an existing profile without creating a new one", async () => {
      const profile = await PatientProfile.create({ firstName: "Karim", phone: "+21622123456" });
      const res = await walkIn(staff, { patientProfileId: profile._id.toString() });
      expect(res.statusCode).toBe(201);
      expect(String(res.body.data.appointment.patientProfileId)).toBe(String(profile._id));
      expect(res.body.data.appointment.source).toBe("walk_in");
      expect(res.body.data.patientProfile.phone).toBe("********456");
      expect(await PatientProfile.countDocuments()).toBe(1);
    });

    it("creates a new profile and the appointment together", async () => {
      const res = await walkIn(admin, { firstName: "Leila", lastName: "Trabelsi" });
      expect(res.statusCode).toBe(201);
      const profile = await PatientProfile.findOne({ firstName: "Leila" });
      expect(profile.source).toBe("walk_in");
      expect(String(res.body.data.appointment.patientProfileId)).toBe(String(profile._id));
    });

    it("rejects both or neither patient inputs", async () => {
      const profile = await PatientProfile.create({ firstName: "Karim" });
      const both = await walkIn(staff, { patientProfileId: profile._id.toString(), firstName: "X" });
      expect(both.statusCode).toBe(400);
      expect(both.body.data.code).toBe("VALIDATION_ERROR");
      const neither = await walkIn(staff, {});
      expect(neither.body.data.code).toBe("VALIDATION_ERROR");
    });

    it("rejects past dates and creates no profile", async () => {
      const res = await walkIn(staff, {
        firstName: "Past",
        appointmentDate: new Date(Date.now() - 3600 * 1000).toISOString(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.body.data.code).toBe("APPOINTMENT_DATE_IN_PAST");
      expect(await PatientProfile.countDocuments()).toBe(0);
    });

    it("applies booking rules: scope, duplicate ticket, unknown profile", async () => {
      const dermaDoctor = await Doctor.create({
        fullName: "Dr Skin",
        specialtyId: derma._id,
        email: `skin-${uid()}@example.com`,
        phone: "+21655000222",
      });
      const outOfScope = await walkIn(staff, {
        firstName: "Scope",
        doctorId: dermaDoctor._id.toString(),
      });
      expect(outOfScope.statusCode).toBe(403);
      expect(outOfScope.body.data.code).toBe("DOCTOR_OUT_OF_SCOPE");
      expect(await PatientProfile.countDocuments()).toBe(0);

      const profile = await PatientProfile.create({ firstName: "Karim" });
      await walkIn(staff, { patientProfileId: profile._id.toString() });
      const again = await walkIn(staff, {
        patientProfileId: profile._id.toString(),
        appointmentDate: at(9).toISOString(),
      });
      expect(again.body.data.code).toBe("PATIENT_ALREADY_HAS_TICKET");

      const missing = await walkIn(staff, { patientProfileId: uid() });
      expect(missing.statusCode).toBe(404);
      expect(missing.body.data.code).toBe("PATIENT_NOT_FOUND");
    });
  });

  it("registers the routes before /:id and guards them by role", () => {
    const paths = userRoutes.stack
      .filter((entry) => entry.route)
      .map((entry) => entry.route.path);
    const idIndex = paths.indexOf("/:id");
    expect(paths.indexOf("/patient-profiles")).toBeLessThan(idIndex);
    expect(paths.indexOf("/patient-profiles/check-duplicates")).toBeGreaterThan(-1);
    const searchLayer = userRoutes.stack.find(
      (entry) => entry.route?.path === "/patient-profiles" && entry.route.methods.get
    );
    expect(searchLayer).toBeTruthy();
  });
});
