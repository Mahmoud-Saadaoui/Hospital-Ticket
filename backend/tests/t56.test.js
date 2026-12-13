const request = require("supertest");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const AuthToken = require("../models/AuthToken");
const AdminAuditLog = require("../models/AdminAuditLog");
const ClinicConfig = require("../models/ClinicConfig");
const { createApp } = require("../app");
const { bookAppointment } = require("../services/bookingService");
const { renderAppointmentConfirmation } = require("../services/notifications/emailTemplates");
const { setGoogleTokenVerifier } = require("../services/googleAuthService");

const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "08:00", end: "16:00" }));
const DAY = "2099-01-02";
const at = (hour, day = DAY) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00.000Z`);
const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);
const PASSWORD = "Correct-Horse-9";
const EMAIL = "walkin.t56@example.com";
const CLIENT_ID = "t56-client.apps.googleusercontent.com";

const as = (user) => {
  const app = createApp();
  const token = jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);
  const auth = (req) => req.set("Authorization", `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
  };
};

const tokenFromLink = (link) => new URL(link).searchParams.get("token");

describe("T56 walk-in patients reach their appointments online", () => {
  let specialty;
  let doctor;
  let staff;
  let sent;
  const notificationService = {
    sendAppointmentConfirmation: async (payload) => {
      sent.push(payload);
      return { status: "sent" };
    },
  };

  const walkIn = (newPatient, hour = 8, day = DAY) =>
    bookAppointment({
      actor: { userId: staff._id, roles: ["admin"], user: staff },
      doctorId: doctor._id,
      appointmentDate: at(hour, day).toISOString(),
      newPatient,
      source: "walk_in",
      notificationService,
    });

  const verifiedPatient = async (overrides = {}) => {
    const user = await User.create({
      name: "Online Self",
      email: EMAIL,
      emailVerified: true,
      roles: ["patient"],
      ...overrides,
    });
    const profile = await PatientProfile.create({
      firstName: "Online",
      lastName: "Self",
      email: user.email,
      userId: user._id,
      source: "online",
    });
    user.patientProfileId = profile._id;
    await user.save();
    return { user, profile };
  };

  beforeAll(() => {
    process.env.ACCESS_TOKEN_SECRET ||= "t56-secret-".padEnd(40, "x");
    process.env.APP_ORIGIN ||= "http://localhost:5173";
  });

  beforeEach(async () => {
    sent = [];
    await ClinicConfig.create({ specialtyMode: "multi" });
    specialty = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });
    doctor = await Doctor.create({
      fullName: "Dr Heart",
      weeklySchedule: ALL_WEEK,
      specialtyId: specialty._id,
    });
    staff = await User.create({
      name: "Admin",
      username: `admin${uid()}`,
      password: "x",
      roles: ["admin"],
    });
  });

  describe("invite", () => {
    it("adds a named activation link to the ticket when no account owns the email", async () => {
      await walkIn({ firstName: "Sami", lastName: "Ben Ali", email: EMAIL });
      expect(sent).toHaveLength(1);
      expect(sent[0].invite.patientName).toBe("Sami Ben Ali");
      expect(sent[0].invite.link).toMatch(/\/accept-invite\?token=/);
      const email = renderAppointmentConfirmation({
        locale: "en",
        barcodeText: "X",
        appointmentDate: at(8),
        timeZone: "Africa/Tunis",
        invite: sent[0].invite,
      });
      expect(email.html).toContain("Activate your account to follow your appointments");
      expect(email.text).toContain("Sami Ben Ali");
    });

    it("sends no invite when the email already has an account", async () => {
      await verifiedPatient();
      await walkIn({ firstName: "Sami", email: EMAIL });
      expect(sent[0].invite).toBeUndefined();
      expect(await AuthToken.countDocuments({ purpose: "account_invite" })).toBe(0);
    });

    it("activates an account on the same profile, once", async () => {
      const appointment = await walkIn({ firstName: "Sami", lastName: "Ben Ali", email: EMAIL });
      const token = tokenFromLink(sent[0].invite.link);
      const app = createApp();

      const noConsent = await request(app)
        .post("/auth/invite/accept")
        .send({ token, password: PASSWORD });
      expect(noConsent.body.data.code).toBe("CONSENT_REQUIRED");
      const weak = await request(app)
        .post("/auth/invite/accept")
        .send({ token, password: "short", acceptPrivacy: true });
      expect(weak.body.data.code).toBe("WEAK_PASSWORD");

      const res = await request(app)
        .post("/auth/invite/accept")
        .send({ token, password: PASSWORD, acceptPrivacy: true });
      expect(res.status).toBe(201);

      const user = await User.findOne({ email: EMAIL });
      expect(user.emailVerified).toBe(true);
      expect(user.consent.version).toBeTruthy();
      expect(await PatientProfile.countDocuments()).toBe(1);
      const profile = await PatientProfile.findById(appointment.patientProfileId);
      expect(String(profile.userId)).toBe(String(user._id));
      expect(String(user.patientProfileId)).toBe(String(profile._id));

      const login = await request(app).post("/auth/login").send({ identifier: EMAIL, password: PASSWORD });
      expect(login.status).toBe(200);
      const mine = await as(user).get("/appointment/mine");
      expect(mine.status).toBe(200);
      expect(JSON.stringify(mine.body)).toContain(String(appointment._id));

      const again = await request(app)
        .post("/auth/invite/accept")
        .send({ token, password: PASSWORD, acceptPrivacy: true });
      expect(again.status).toBe(400);
      expect(again.body.data.code).toBe("INVITE_INVALID");
    });

    it("rejects unknown and expired tokens with INVITE_INVALID", async () => {
      await walkIn({ firstName: "Sami", email: EMAIL });
      await AuthToken.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      const app = createApp();
      for (const token of [tokenFromLink(sent[0].invite.link), "unknown-token"]) {
        const res = await request(app)
          .post("/auth/invite/accept")
          .send({ token, password: PASSWORD, acceptPrivacy: true });
        expect(res.status).toBe(400);
        expect(res.body.data.code).toBe("INVITE_INVALID");
      }
      expect(await User.countDocuments({ email: EMAIL })).toBe(0);
    });

    it("answers USER_ALREADY_EXISTS when the email registered after the invite", async () => {
      await walkIn({ firstName: "Sami", email: EMAIL });
      await verifiedPatient();
      const res = await request(createApp())
        .post("/auth/invite/accept")
        .send({ token: tokenFromLink(sent[0].invite.link), password: PASSWORD, acceptPrivacy: true });
      expect(res.status).toBe(409);
      expect(res.body.data.code).toBe("USER_ALREADY_EXISTS");
    });
  });

  describe("claim", () => {
    it("lists the walk-in profile with names and a count only, and moves it on yes", async () => {
      const first = await walkIn({ firstName: "Sami", lastName: "Ben Ali", email: EMAIL, phone: "+21698765432" });
      await walkIn({ firstName: "Sami", lastName: "Ben Ali", email: EMAIL }, 9, "2099-01-03");
      const walkInProfile = await PatientProfile.findById(first.patientProfileId);
      const { user, profile } = await verifiedPatient();

      const list = await as(user).get("/users/me/claimable-profiles");
      expect(list.status).toBe(200);
      // The second booking created a second walk-in profile for the same email.
      expect(list.body.data.profiles.length).toBeGreaterThanOrEqual(1);
      const entry = list.body.data.profiles.find((row) => row._id === String(walkInProfile._id));
      expect(entry).toEqual({
        _id: String(walkInProfile._id),
        firstName: "Sami",
        lastName: "Ben Ali",
        appointmentCount: 1,
      });
      expect(JSON.stringify(list.body)).not.toContain(EMAIL);
      expect(JSON.stringify(list.body)).not.toContain("98765432");

      const res = await as(user).post("/users/me/claim-walk-in", { profileId: walkInProfile._id });
      expect(res.status).toBe(200);
      expect(res.body.data.movedAppointments).toBe(1);

      const moved = await Appointment.findById(first._id);
      expect(String(moved.patientProfileId)).toBe(String(profile._id));
      const shell = await PatientProfile.findById(walkInProfile._id);
      expect(String(shell.mergedInto)).toBe(String(profile._id));
      expect(String(shell.claimedBy)).toBe(String(user._id));
      expect(shell.claimedAt).toBeTruthy();
      expect(shell.email).toBeNull();
      expect(shell.phone).toBeNull();
      const audit = await AdminAuditLog.findOne({ action: "patient.claim_walk_in" });
      expect(String(audit.targetId)).toBe(String(walkInProfile._id));

      const mine = await as(user).get("/appointment/mine");
      expect(JSON.stringify(mine.body)).toContain(String(first._id));

      const exported = await as(user).get("/users/me/export");
      expect(JSON.stringify(exported.body)).toContain(String(first._id));

      const after = await as(user).get("/users/me/claimable-profiles");
      expect(after.body.data.profiles.map((row) => row._id)).not.toContain(String(walkInProfile._id));
      const twice = await as(user).post("/users/me/claim-walk-in", { profileId: walkInProfile._id });
      expect(twice.status).toBe(404);
    });

    it("lists nothing and refuses the claim until the email is verified", async () => {
      const first = await walkIn({ firstName: "Sami", email: EMAIL });
      const { user } = await verifiedPatient({ emailVerified: false });
      const list = await as(user).get("/users/me/claimable-profiles");
      expect(list.body.data.profiles).toEqual([]);
      const res = await as(user).post("/users/me/claim-walk-in", { profileId: first.patientProfileId });
      expect(res.status).toBe(403);
      expect(res.body.data.code).toBe("EMAIL_NOT_VERIFIED");
    });

    it("lists the profile after Google sign-in with the same verified email", async () => {
      const previous = process.env.GOOGLE_CLIENT_ID;
      process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
      setGoogleTokenVerifier(async ({ credential }) => JSON.parse(credential));
      try {
        await walkIn({ firstName: "Sami", email: EMAIL });
        const res = await request(createApp())
          .post("/auth/google")
          .send({
            credential: JSON.stringify({
              iss: "https://accounts.google.com",
              aud: CLIENT_ID,
              sub: "g-t56",
              email: EMAIL,
              email_verified: true,
            }),
            acceptPrivacy: true,
          });
        expect(res.status).toBe(200);
        const user = await User.findOne({ email: EMAIL });
        const list = await as(user).get("/users/me/claimable-profiles");
        expect(list.body.data.profiles).toHaveLength(1);
      } finally {
        setGoogleTokenVerifier();
        if (previous === undefined) delete process.env.GOOGLE_CLIENT_ID;
        else process.env.GOOGLE_CLIENT_ID = previous;
      }
    });

    it("moves nothing on a same-doctor same-day collision (CLAIM_CONFLICT)", async () => {
      const first = await walkIn({ firstName: "Sami", email: EMAIL });
      const { user, profile } = await verifiedPatient();
      await Appointment.create({
        barcodeToken: `T56-${uid()}`,
        doctorId: doctor._id,
        specialtyId: specialty._id,
        patientProfileId: profile._id,
        appointmentDateUtc: at(10),
      });
      const res = await as(user).post("/users/me/claim-walk-in", { profileId: first.patientProfileId });
      expect(res.status).toBe(409);
      expect(res.body.data.code).toBe("CLAIM_CONFLICT");
      const untouched = await Appointment.findById(first._id);
      expect(String(untouched.patientProfileId)).toBe(String(first.patientProfileId));
      const walkInProfile = await PatientProfile.findById(first.patientProfileId);
      expect(walkInProfile.mergedInto).toBeNull();
      expect(walkInProfile.email).toBe(EMAIL);
    });

    it("records a decline so the question does not return, and refuses other emails", async () => {
      const first = await walkIn({ firstName: "Sami", email: EMAIL });
      const { user } = await verifiedPatient();
      const stranger = await User.create({
        name: "Other",
        email: "other.t56@example.com",
        emailVerified: true,
        roles: ["patient"],
      });
      const foreign = await as(stranger).post("/users/me/claim-walk-in", {
        profileId: first.patientProfileId,
      });
      expect(foreign.status).toBe(404);

      const declined = await as(user).post(
        `/users/me/claimable-profiles/${first.patientProfileId}/decline`
      );
      expect(declined.status).toBe(200);
      const list = await as(user).get("/users/me/claimable-profiles");
      expect(list.body.data.profiles).toEqual([]);
      const claim = await as(user).post("/users/me/claim-walk-in", { profileId: first.patientProfileId });
      expect(claim.status).toBe(404);
    });

    it("is refused to staff", async () => {
      const res = await as(staff).get("/users/me/claimable-profiles");
      expect(res.status).toBe(403);
    });
  });

  describe("prevention", () => {
    it("matches by email and flags an email that has an account, without returning it", async () => {
      const { profile } = await verifiedPatient();
      const res = await as(staff).post("/users/patient-profiles/check-duplicates", {
        firstName: "Someone",
        lastName: "Else",
        email: ` ${EMAIL.toUpperCase()} `,
      });
      expect(res.status).toBe(200);
      expect(res.body.data.emailHasAccount).toBe(true);
      expect(res.body.data.possibleDuplicates.map((row) => row._id)).toContain(String(profile._id));
      expect(JSON.stringify(res.body)).not.toContain(EMAIL);

      const none = await as(staff).post("/users/patient-profiles/check-duplicates", {
        firstName: "Nobody",
        email: "free.t56@example.com",
      });
      expect(none.body.data.emailHasAccount).toBe(false);
    });
  });
});
