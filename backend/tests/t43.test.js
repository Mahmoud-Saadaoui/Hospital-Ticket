const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const AuthIdentity = require("../models/AuthIdentity");
const AuthToken = require("../models/AuthToken");
const ContactRegistry = require("../models/ContactRegistry");
const NotificationDelivery = require("../models/NotificationDelivery");
const RefreshSession = require("../models/RefreshSession");
const AdminAuditLog = require("../models/AdminAuditLog");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const { createApp } = require("../app");
const { setGoogleTokenVerifier } = require("../services/googleAuthService");
const { createRefreshSession } = require("../services/refreshSessionService");

const PASSWORD = "Correct-Horse-9";
const CLIENT_ID = "t43-client.apps.googleusercontent.com";
const NAME = "Yasmine Trabelsi";
const EMAIL = "yasmine.t43@example.com";
const PHONE = "+21622333444";
const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);
const DAY = 24 * 60 * 60 * 1000;

const as = (user) => {
  const app = createApp();
  const token = jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);
  const auth = (req) => req.set("Authorization", `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
    del: (url, body) => auth(request(app).delete(url)).send(body),
  };
};

const googleCredential = (sub, email = EMAIL) =>
  JSON.stringify({
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub,
    email,
    email_verified: true,
  });

describe("T43 data export and account deletion", () => {
  let specialty;
  let doctor;
  let patient;
  let profile;
  let other;
  let otherProfile;
  let admin;
  let past;
  let future;
  const previousClientId = process.env.GOOGLE_CLIENT_ID;

  const book = (overrides = {}) =>
    Appointment.create({
      barcodeToken: `T43-${uid()}`,
      doctorId: doctor._id,
      specialtyId: specialty._id,
      patientProfileId: profile._id,
      appointmentDateUtc: new Date(Date.now() + 10 * DAY),
      ...overrides,
    });

  beforeAll(() => {
    process.env.ACCESS_TOKEN_SECRET ||= "t43-secret-".padEnd(40, "x");
  });

  beforeEach(async () => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
    setGoogleTokenVerifier(async ({ credential }) => JSON.parse(credential));

    specialty = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "قلب" },
    });
    doctor = await Doctor.create({ fullName: "Dr Heart", specialtyId: specialty._id });
    patient = await User.create({
      name: NAME,
      email: EMAIL,
      phone: PHONE,
      emailVerified: true,
      password: await bcrypt.hash(PASSWORD, 4),
      roles: ["patient"],
      consent: { version: 2, acceptedAt: new Date("2026-01-01T00:00:00Z") },
    });
    profile = await PatientProfile.create({
      firstName: "Yasmine",
      lastName: "Trabelsi",
      email: EMAIL,
      phone: PHONE,
      userId: patient._id,
    });
    patient.patientProfileId = profile._id;
    await patient.save();
    await ContactRegistry.create({
      kind: "email",
      normalizedValue: EMAIL,
      ownerType: "User",
      ownerId: patient._id,
    });

    other = await User.create({
      name: "Other Person",
      email: `other-${uid()}@example.com`,
      password: await bcrypt.hash(PASSWORD, 4),
      roles: ["patient"],
    });
    otherProfile = await PatientProfile.create({
      firstName: "Other",
      lastName: "Person",
      userId: other._id,
    });
    admin = await User.create({
      name: "Admin",
      username: `admin-${uid()}`,
      password: await bcrypt.hash(PASSWORD, 4),
      roles: ["admin"],
    });

    past = await book({ appointmentDateUtc: new Date(Date.now() - 10 * DAY), status: "completed" });
    future = await book();
    await book({ patientProfileId: otherProfile._id, appointmentDateUtc: new Date(Date.now() + 11 * DAY) });
    await NotificationDelivery.create({
      type: "reminder",
      channel: "email",
      recipientUserId: patient._id,
      recipientEmail: EMAIL,
      templateKey: "reminder",
      appointmentId: future._id,
      status: "sent",
    });
  });

  afterEach(() => {
    setGoogleTokenVerifier();
    if (previousClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousClientId;
  });

  describe("GET /users/me/export", () => {
    it("returns the account, profile, appointments and consent, nothing about others", async () => {
      const res = await as(patient).get("/users/me/export");
      expect(res.status).toBe(200);
      expect(res.headers["content-disposition"]).toMatch(/attachment/);
      const data = res.body.data;
      expect(data.account).toMatchObject({ name: NAME, email: EMAIL, phone: PHONE });
      expect(data.profile).toMatchObject({ firstName: "Yasmine", lastName: "Trabelsi" });
      expect(data.consent).toEqual({ version: 2, acceptedAt: "2026-01-01T00:00:00.000Z" });
      expect(data.appointments).toHaveLength(2);
      expect(data.appointments.map((row) => row.status).sort()).toEqual(["booked", "completed"]);
      expect(data.appointments[0]).toMatchObject({ doctor: "Dr Heart" });
      expect(data.appointments[0].specialty).toMatchObject({ en: "Cardiology" });

      const text = JSON.stringify(data);
      expect(text).not.toContain("Other");
      expect(text).not.toContain(String(other._id));
      expect(text).not.toMatch(/password|barcode|token/i);
    });

    it("is refused to staff and admins", async () => {
      const res = await as(admin).get("/users/me/export");
      expect(res.status).toBe(403);
    });
  });

  describe("DELETE /users/me", () => {
    it("requires re-authentication", async () => {
      const missing = await as(patient).del("/users/me", {});
      expect(missing.status).toBe(400);
      expect(missing.body.data.code).toBe("REAUTH_REQUIRED");

      const wrong = await as(patient).del("/users/me", { password: "nope-nope-nope" });
      expect(wrong.status).toBe(400);
      expect(wrong.body.data.code).toBe("CURRENT_PASSWORD_INVALID");

      const user = await User.findById(patient._id).lean();
      expect(user.name).toBe(NAME);
      expect(user.isActive).toBe(true);
    });

    it("is refused to an admin", async () => {
      const res = await as(admin).del("/users/me", { password: PASSWORD });
      expect(res.status).toBe(403);
      expect((await User.findById(admin._id).lean()).isActive).toBe(true);
    });

    it("anonymizes everything and keeps past appointments linked", async () => {
      await AuthIdentity.create({
        provider: "google",
        providerUserId: "g-43",
        userId: patient._id,
        emailAtLink: EMAIL,
      });
      await AuthToken.create({
        userId: patient._id,
        purpose: "password_reset",
        tokenHash: `hash-${uid()}`,
        expiresAt: new Date(Date.now() + DAY),
      });
      await createRefreshSession(patient._id);

      const res = await as(patient).del("/users/me", { password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.data.cancelledAppointments).toBe(1);

      const user = await User.findById(patient._id).select("+password").lean();
      const savedProfile = await PatientProfile.findById(profile._id).lean();
      expect(user.isActive).toBe(false);
      expect(user.password).toBeUndefined();
      expect(user.anonymizedAt).toBeInstanceOf(Date);
      expect(savedProfile.anonymizedAt).toBeInstanceOf(Date);

      // No original name, email or phone remains anywhere.
      const leftovers = JSON.stringify([
        user,
        savedProfile,
        await ContactRegistry.find({}).lean(),
        await NotificationDelivery.find({}).lean(),
      ]);
      for (const value of [NAME, "Yasmine", "Trabelsi", EMAIL, PHONE, "22333444"]) {
        expect(leftovers).not.toContain(value);
      }

      expect(await AuthIdentity.countDocuments({ userId: patient._id })).toBe(0);
      expect(await AuthToken.countDocuments({ userId: patient._id })).toBe(0);
      expect(await RefreshSession.countDocuments({ userId: patient._id, revokedAt: null })).toBe(0);

      const pastAfter = await Appointment.findById(past._id).lean();
      const futureAfter = await Appointment.findById(future._id).lean();
      expect(pastAfter.status).toBe("completed");
      expect(String(pastAfter.patientProfileId)).toBe(String(profile._id));
      expect(futureAfter.status).toBe("cancelled");
      expect(futureAfter.cancelReason).toBe("account_deleted");
      expect(String(futureAfter.patientProfileId)).toBe(String(profile._id));
      expect(await AppointmentStatusAudit.countDocuments({ appointmentId: future._id })).toBe(1);

      // The other patient is untouched.
      expect((await User.findById(other._id).lean()).name).toBe("Other Person");
      expect((await PatientProfile.findById(otherProfile._id).lean()).firstName).toBe("Other");

      // The old token no longer works.
      const after = await as(patient).get("/users/me");
      expect(after.status).toBe(401);
    });

    it("accepts a Google re-authentication for a Google-only account", async () => {
      await User.updateOne({ _id: patient._id }, { $unset: { password: "" } });
      await AuthIdentity.create({ provider: "google", providerUserId: "g-43", userId: patient._id });

      const foreign = await as(patient).del("/users/me", { googleCredential: googleCredential("g-other") });
      expect(foreign.status).toBe(400);
      expect(foreign.body.data.code).toBe("GOOGLE_TOKEN_INVALID");

      const res = await as(patient).del("/users/me", { googleCredential: googleCredential("g-43") });
      expect(res.status).toBe(200);
      expect((await User.findById(patient._id).lean()).anonymizedAt).toBeInstanceOf(Date);
      expect(await AuthIdentity.countDocuments({ userId: patient._id })).toBe(0);
    });
  });

  describe("POST /users/patient-profiles/:id/anonymize", () => {
    it("lets an admin anonymize a walk-in profile and records it", async () => {
      const walkIn = await PatientProfile.create({
        firstName: "Walid",
        lastName: "Walkin",
        phone: "+21655111222",
        source: "walk_in",
      });
      const res = await as(admin).post(`/users/patient-profiles/${walkIn._id}/anonymize`);
      expect(res.status).toBe(200);
      const saved = await PatientProfile.findById(walkIn._id).lean();
      expect(JSON.stringify(saved)).not.toMatch(/Walid|Walkin|55111222/);
      const audit = await AdminAuditLog.findOne({ action: "patient.anonymize" }).lean();
      expect(String(audit.targetId)).toBe(String(walkIn._id));
      expect(String(audit.actorUserId)).toBe(String(admin._id));
    });

    it("also anonymizes the linked account", async () => {
      const res = await as(admin).post(`/users/patient-profiles/${profile._id}/anonymize`);
      expect(res.status).toBe(200);
      const user = await User.findById(patient._id).lean();
      expect(user.anonymizedAt).toBeInstanceOf(Date);
      expect(user.email).not.toBe(EMAIL);
    });

    it("is refused to non-admins and to unknown profiles", async () => {
      const denied = await as(patient).post(`/users/patient-profiles/${otherProfile._id}/anonymize`);
      expect(denied.status).toBe(403);
      expect((await PatientProfile.findById(otherProfile._id).lean()).firstName).toBe("Other");

      const missing = await as(admin).post(
        `/users/patient-profiles/${new mongoose.Types.ObjectId()}/anonymize`
      );
      expect(missing.status).toBe(404);
      expect(missing.body.data.code).toBe("PATIENT_NOT_FOUND");
    });
  });
});
