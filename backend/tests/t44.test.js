const request = require("supertest");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const TicketPrintAudit = require("../models/TicketPrintAudit");
const AdminAuditLog = require("../models/AdminAuditLog");
const ClinicConfig = require("../models/ClinicConfig");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const { createApp } = require("../app");
const { runRetention } = require("../jobs/retentionJob");
const { startJobs, RETENTION_SCHEDULE } = require("../jobs");
const { createRefreshSession } = require("../services/refreshSessionService");

const NOW = new Date("2026-12-01T03:00:00Z");
const YEAR = 365 * 24 * 60 * 60 * 1000;
const yearsAgo = (years) => new Date(NOW.getTime() - years * YEAR);
const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);
const silent = { error: vi.fn(), log: vi.fn() };

// Mongoose timestamps refuse a back-dated createdAt, so write it directly.
const backdate = (Model, id, date) =>
  Model.collection.updateOne({ _id: id }, { $set: { createdAt: date } });

describe("T44 retention job", () => {
  let specialty;
  let doctor;
  let config;

  const patient = async ({ createdYearsAgo = 7, lastLoginYearsAgo = null, roles = ["patient"], withUser = true } = {}) => {
    const user = withUser
      ? await User.create({
          name: "Old Patient",
          email: `old-${uid()}@example.com`,
          phone: "+21622000111",
          password: "x".repeat(20),
          roles,
          lastLoginAt: lastLoginYearsAgo === null ? null : yearsAgo(lastLoginYearsAgo),
        })
      : null;
    const profile = await PatientProfile.create({
      firstName: "Old",
      lastName: "Patient",
      email: `profile-${uid()}@example.com`,
      phone: "+21622000222",
      userId: user?._id ?? null,
    });
    await backdate(PatientProfile, profile._id, yearsAgo(createdYearsAgo));
    if (user) await backdate(User, user._id, yearsAgo(createdYearsAgo));
    return { user, profile };
  };

  // A past appointment was also booked in the past.
  const book = async (profileId, date) => {
    const appointment = await Appointment.create({
      barcodeToken: `T44-${uid()}`,
      doctorId: doctor._id,
      specialtyId: specialty._id,
      patientProfileId: profileId,
      appointmentDateUtc: date,
      status: date < NOW ? "completed" : "booked",
    });
    if (date < NOW) await backdate(Appointment, appointment._id, date);
    return appointment;
  };

  beforeEach(async () => {
    specialty = await Specialty.create({
      key: `gp-${uid()}`,
      name: { fr: "Généraliste", en: "General", ar: "عام" },
    });
    doctor = await Doctor.create({ fullName: "Dr Old", specialtyId: specialty._id });
    config = await ClinicConfig.create({ singletonKey: "default", name: { fr: "Clinique" } });
  });

  it("anonymizes an inactive profile and its account", async () => {
    const { user, profile } = await patient({ lastLoginYearsAgo: 6 });
    const appointment = await book(profile._id, yearsAgo(6));

    const summary = await runRetention({ now: NOW, logger: silent });
    expect(summary).toMatchObject({ retentionYears: 5, anonymizedProfiles: 1, anonymizedAccounts: 1, failed: 0 });

    const savedProfile = await PatientProfile.findById(profile._id).lean();
    expect(savedProfile).toMatchObject({ firstName: "Anonymized", lastName: "", email: null, phone: null });
    expect(savedProfile.anonymizedAt).toEqual(NOW);
    const savedUser = await User.findById(user._id).lean();
    expect(savedUser.name).toBe("Anonymized");
    expect(savedUser.email).toMatch(/@anonymized\.invalid$/);
    expect(savedUser.phone).toBeUndefined();
    expect(savedUser.isActive).toBe(false);
    // History stays, naming nobody.
    expect(await Appointment.exists({ _id: appointment._id, patientProfileId: profile._id })).not.toBeNull();
  });

  it("anonymizes a walk-in profile with no account", async () => {
    const { profile } = await patient({ withUser: false });
    expect((await runRetention({ now: NOW, logger: silent })).anonymizedProfiles).toBe(1);
    expect((await PatientProfile.findById(profile._id).lean()).firstName).toBe("Anonymized");
  });

  it("keeps profiles with a recent appointment, recent login, recent creation, or a staff account", async () => {
    const recentVisit = await patient({ lastLoginYearsAgo: 6 });
    await book(recentVisit.profile._id, yearsAgo(1));
    const futureVisit = await patient({ withUser: false });
    await book(futureVisit.profile._id, new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000));
    const recentLogin = await patient({ lastLoginYearsAgo: 1 });
    const newcomer = await patient({ createdYearsAgo: 1 });
    const staff = await patient({ roles: ["staff"], lastLoginYearsAgo: 6 });

    const summary = await runRetention({ now: NOW, logger: silent });
    expect(summary.anonymizedProfiles).toBe(0);
    for (const kept of [recentVisit, futureVisit, recentLogin, newcomer, staff]) {
      expect((await PatientProfile.findById(kept.profile._id).lean()).anonymizedAt).toBeNull();
    }
  });

  it("uses the clinic's retentionYears", async () => {
    await ClinicConfig.updateOne({ _id: config._id }, { $set: { retentionYears: 10 } });
    const { profile } = await patient({ createdYearsAgo: 7, lastLoginYearsAgo: 7 });
    const summary = await runRetention({ now: NOW, logger: silent });
    expect(summary).toMatchObject({ retentionYears: 10, anonymizedProfiles: 0 });
    expect((await PatientProfile.findById(profile._id).lean()).anonymizedAt).toBeNull();
  });

  it("purges audit rows older than retentionYears and keeps recent ones", async () => {
    const { profile } = await patient({ createdYearsAgo: 1 });
    const appointment = await book(profile._id, yearsAgo(1));
    const oldAdmin = await AdminAuditLog.create({ action: "doctor.create", targetType: "Doctor", at: yearsAgo(6) });
    const newAdmin = await AdminAuditLog.create({ action: "doctor.create", targetType: "Doctor", at: yearsAgo(1) });
    const oldStatus = await AppointmentStatusAudit.create({
      appointmentId: appointment._id,
      fromStatus: "booked",
      toStatus: "completed",
      source: "api",
    });
    await backdate(AppointmentStatusAudit, oldStatus._id, yearsAgo(6));
    const newStatus = await AppointmentStatusAudit.create({
      appointmentId: appointment._id,
      fromStatus: "booked",
      toStatus: "checked_in",
      source: "api",
    });
    const oldPrint = await TicketPrintAudit.create({
      appointmentId: appointment._id,
      action: "print",
      actorUserId: new mongoose.Types.ObjectId(),
    });
    await backdate(TicketPrintAudit, oldPrint._id, yearsAgo(6));

    const summary = await runRetention({ now: NOW, logger: silent });
    expect(summary).toMatchObject({ purgedAdminAudits: 1, purgedStatusAudits: 1, purgedPrintAudits: 1 });
    expect(await AdminAuditLog.exists({ _id: oldAdmin._id })).toBeNull();
    expect(await AdminAuditLog.exists({ _id: newAdmin._id })).not.toBeNull();
    expect(await AppointmentStatusAudit.exists({ _id: newStatus._id })).not.toBeNull();
    expect(await TicketPrintAudit.exists({ _id: oldPrint._id })).toBeNull();
  });

  it("is idempotent and writes a summary to the admin audit log", async () => {
    await patient({ lastLoginYearsAgo: 6 });
    await AdminAuditLog.create({ action: "doctor.create", targetType: "Doctor", at: yearsAgo(6) });

    const first = await runRetention({ now: NOW, logger: silent });
    const second = await runRetention({ now: NOW, logger: silent });
    expect(first).toMatchObject({ anonymizedProfiles: 1, purgedAdminAudits: 1 });
    expect(second).toMatchObject({ anonymizedProfiles: 0, anonymizedAccounts: 0, purgedAdminAudits: 0 });

    const entries = await AdminAuditLog.find({ action: "retention.run" }).sort({ at: 1 }).lean();
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      actorUserId: null,
      targetType: "ClinicConfig",
      meta: { retentionYears: 5, anonymizedProfiles: 1, anonymizedAccounts: 1, purgedAdminAudits: 1 },
    });
    // Counts only: no name, email or phone in the summary.
    expect(JSON.stringify(entries[0].meta)).not.toMatch(/@|Old|\+216/);
  });

  it("stamps lastLoginAt whenever a session is opened", async () => {
    const user = await User.create({ name: "P", email: `p-${uid()}@example.com`, password: "x".repeat(20) });
    await createRefreshSession(user._id, { now: NOW });
    expect((await User.findById(user._id).lean()).lastLoginAt).toEqual(NOW);
  });

  it("schedules the job monthly", () => {
    const cron = { schedule: vi.fn(() => ({})) };
    expect(startJobs({ env: { RUN_JOBS: "true" }, cron, timezone: "Africa/Tunis" })).toHaveLength(5);
    expect(RETENTION_SCHEDULE).toBe("0 4 1 * *");
    expect(cron.schedule).toHaveBeenCalledWith(RETENTION_SCHEDULE, expect.any(Function), {
      timezone: "Africa/Tunis",
    });
  });

  describe("retentionYears setting", () => {
    let client;

    beforeAll(() => {
      process.env.ACCESS_TOKEN_SECRET ||= "t44-secret-".padEnd(40, "x");
    });

    beforeEach(async () => {
      const admin = await User.create({ name: "Admin", username: `admin-${uid()}`, password: "x".repeat(20), roles: ["admin"] });
      const token = jwt.sign({ userInfo: { id: admin._id } }, process.env.ACCESS_TOKEN_SECRET);
      const app = createApp();
      client = {
        get: (url) => request(app).get(url).set("Authorization", `Bearer ${token}`),
        patch: (url, body) => request(app).patch(url).set("Authorization", `Bearer ${token}`).send(body),
      };
    });

    it("defaults to 5 and is editable by the admin", async () => {
      expect((await client.get("/clinic/settings")).body.data.settings.retentionYears).toBe(5);
      const res = await client.patch("/clinic/settings", { retentionYears: 10 });
      expect(res.status).toBe(200);
      expect(res.body.data.settings.retentionYears).toBe(10);
      expect((await ClinicConfig.findById(config._id).lean()).retentionYears).toBe(10);
    });

    it.each([0, 51, 2.5, "5"])("rejects retentionYears %j", async (value) => {
      const res = await client.patch("/clinic/settings", { retentionYears: value });
      expect(res.status).toBe(400);
      expect(res.body.data.code).toBe("VALIDATION_ERROR");
    });
  });
});
