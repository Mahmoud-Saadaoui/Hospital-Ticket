const request = require("supertest");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const AdminAuditLog = require("../models/AdminAuditLog");
const ClinicConfig = require("../models/ClinicConfig");
const { createApp } = require("../app");
const { getAdminOverview, addDays } = require("../services/overviewService");

const SECRET = "x".repeat(40);
const uid = () => new mongoose.Types.ObjectId().toString();
// Africa/Tunis is UTC+1: 2099-03-10T09:00Z is 10:00 local on 2099-03-10.
const NOW = new Date("2099-03-10T09:00:00.000Z");
const TODAY = "2099-03-10";

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

const as = (user) => {
  const app = createApp();
  const token = jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);
  return { get: (url) => request(app).get(url).set("Authorization", `Bearer ${token}`) };
};

const makeUser = (name, roles, extra = {}) =>
  User.create({
    name,
    username: roles.includes("patient") ? undefined : `${name}-${uid()}`.toLowerCase(),
    email: `${name}-${uid()}@example.com`,
    password: "x",
    roles,
    ...extra,
  });

describe("T45 admin overview", () => {
  let cardio;
  let derma;
  let cardioDoctor;
  let dermaDoctor;
  let minute = 0;

  // Each booking gets its own patient and minute so no unique index trips.
  const book = async (dateKey, status, doctor = cardioDoctor, specialty = cardio) => {
    const profile = await PatientProfile.create({
      firstName: "P",
      lastName: uid(),
      email: `${uid()}@example.com`,
    });
    minute += 1;
    const at = new Date(`${dateKey}T08:00:00.000Z`);
    at.setUTCMinutes(minute);
    return Appointment.create({
      barcodeToken: `T45-${uid()}`,
      doctorId: doctor._id,
      specialtyId: specialty._id,
      patientProfileId: profile._id,
      appointmentDateUtc: at,
      status,
    });
  };

  beforeEach(async () => {
    minute = 0;
    await ClinicConfig.create({ specialtyMode: "multi", timezone: "Africa/Tunis" });
    const specialty = (key, displayOrder) =>
      Specialty.create({ key: `${key}-${uid()}`, name: { fr: key, en: key, ar: key }, displayOrder });
    cardio = await specialty("cardio", 1);
    derma = await specialty("derma", 2);
    const schedule = [{ weekday: 1, start: "08:00", end: "12:00" }];
    cardioDoctor = await Doctor.create({ fullName: "Dr Heart", specialtyId: cardio._id, weeklySchedule: schedule });
    dermaDoctor = await Doctor.create({ fullName: "Dr Skin", specialtyId: derma._id, weeklySchedule: schedule });
  });

  it("counts today per status and per specialty", async () => {
    await book(TODAY, "booked");
    await book(TODAY, "booked");
    await book(TODAY, "checked_in");
    await book(TODAY, "cancelled");
    await book(TODAY, "completed", dermaDoctor, derma);
    await book(addDays(TODAY, 1), "booked"); // not today

    const { today } = await getAdminOverview({ now: NOW });
    expect(today.date).toBe(TODAY);
    expect(today.counts).toEqual({
      booked: 2,
      checked_in: 1,
      completed: 1,
      cancelled: 1,
      no_show: 0,
      total: 5,
    });
    expect(today.bySpecialty.map((row) => [row.specialty.key, row.counts.total])).toEqual([
      [cardio.key, 4],
      [derma.key, 1],
    ]);
    expect(today.bySpecialty[0].counts.booked).toBe(2);
    expect(today.bySpecialty[1].counts.completed).toBe(1);
  });

  it("gives the load of the next 7 days without cancelled appointments", async () => {
    await book(TODAY, "booked"); // today is not part of the next 7 days
    await book(addDays(TODAY, 1), "booked");
    await book(addDays(TODAY, 1), "booked");
    await book(addDays(TODAY, 1), "cancelled");
    await book(addDays(TODAY, 7), "booked");
    await book(addDays(TODAY, 8), "booked"); // too far

    const { next7Days } = await getAdminOverview({ now: NOW });
    expect(next7Days).toHaveLength(7);
    expect(next7Days[0]).toEqual({ date: "2099-03-11", count: 2 });
    expect(next7Days[6]).toEqual({ date: "2099-03-17", count: 1 });
    expect(next7Days.slice(1, 6).every((day) => day.count === 0)).toBe(true);
  });

  it("computes the 30-day no-show rate over resolved past appointments", async () => {
    await book(addDays(TODAY, -1), "no_show");
    await book(addDays(TODAY, -30), "completed");
    await book(addDays(TODAY, -10), "completed");
    await book(addDays(TODAY, -10), "checked_in");
    await book(addDays(TODAY, -5), "cancelled"); // not counted
    await book(addDays(TODAY, -31), "no_show"); // outside the window
    await book(TODAY, "no_show"); // today is excluded

    const { noShow } = await getAdminOverview({ now: NOW });
    expect(noShow).toMatchObject({ days: 30, from: "2099-02-08", to: "2099-03-09", noShow: 1, total: 4 });
    expect(noShow.rate).toBeCloseTo(0.25);
  });

  it("has no rate when nothing happened in 30 days", async () => {
    const { noShow } = await getAdminOverview({ now: NOW });
    expect(noShow).toMatchObject({ noShow: 0, total: 0, rate: null });
  });

  it("reports each setup step and completes once everything is set", async () => {
    await Doctor.create({ fullName: "Dr Nobody", specialtyId: cardio._id });
    let { checklist } = await getAdminOverview({ now: NOW });
    const state = (list) => Object.fromEntries(list.items.map((item) => [item.key, item.done]));
    expect(state(checklist)).toEqual({
      settings: false,
      logo: false,
      hours: false,
      specialties: true,
      doctors: false, // Dr Nobody has no schedule
      staff: false,
      privacy: false,
    });
    expect(checklist.complete).toBe(false);

    await ClinicConfig.updateOne(
      {},
      {
        $set: {
          "name.fr": "Clinique",
          "contact.phone": "+21671000000",
          "logo.url": "https://example.com/logo.png",
          "privacyPolicy.fr": "Notre politique",
        },
      }
    );
    await AdminAuditLog.create({ action: "clinic.hours_update", targetType: "ClinicConfig" });
    await Doctor.updateOne({ fullName: "Dr Nobody" }, { $set: { status: "suspended" } });
    await makeUser("off", ["staff"], { isActive: false });
    ({ checklist } = await getAdminOverview({ now: NOW }));
    expect(state(checklist).staff).toBe(false);
    expect(state(checklist).doctors).toBe(true);

    await makeUser("desk", ["staff"], { allSpecialties: true });
    ({ checklist } = await getAdminOverview({ now: NOW }));
    expect(checklist.items.every((item) => item.done)).toBe(true);
    expect(checklist.complete).toBe(true);
  });

  it("is admin only over HTTP", async () => {
    const admin = await makeUser("admin", ["admin"]);
    const staff = await makeUser("staff", ["staff"], { specialtyIds: [cardio._id] });
    const patient = await makeUser("patient", ["patient"]);

    const ok = await as(admin).get("/appointment/workspace/overview");
    expect(ok.status).toBe(200);
    expect(ok.body.data).toHaveProperty("today.counts.total");
    expect(ok.body.data.next7Days).toHaveLength(7);
    expect(ok.body.data).toHaveProperty("noShow.days", 30);
    expect(ok.body.data.checklist.items).toHaveLength(7);

    expect((await as(staff).get("/appointment/workspace/overview")).status).toBe(403);
    expect((await as(patient).get("/appointment/workspace/overview")).status).toBe(403);
    expect((await request(createApp()).get("/appointment/workspace/overview")).status).toBe(401);
  });
});
