const request = require("supertest");
const mongoose = require("mongoose");
const ClinicConfig = require("../models/ClinicConfig");
const Appointment = require("../models/Appointment");
const AdminAuditLog = require("../models/AdminAuditLog");
const { createApp } = require("../app");
const { DEFAULT_TIMEZONE } = require("../config/clinic");
const {
  clinicLocalToUtc,
  getClinicDateKey,
  getClinicDayBounds,
  isValidClinicSlot,
} = require("../utils/timezone");
const {
  getClinicTimezone,
  setClinicTimezone,
} = require("../services/clinicConfigService");

const NY = "America/New_York";

describe("T24 timezone helpers take the timezone as an argument", () => {
  it("computes New York day keys across the DST switch", () => {
    // 2030-03-10 is the spring-forward day in New York (EST -5 → EDT -4).
    expect(getClinicDateKey(new Date("2030-03-10T04:59:00.000Z"), NY)).toBe("2030-03-09");
    expect(getClinicDateKey(new Date("2030-03-10T05:00:00.000Z"), NY)).toBe("2030-03-10");
    // After the switch, local midnight is 04:00Z.
    expect(getClinicDateKey(new Date("2030-03-11T03:59:00.000Z"), NY)).toBe("2030-03-10");
    expect(getClinicDateKey(new Date("2030-03-11T04:00:00.000Z"), NY)).toBe("2030-03-11");
    // The same instant is a different day in Tunis.
    expect(getClinicDateKey(new Date("2030-03-10T04:59:00.000Z"), "Africa/Tunis")).toBe("2030-03-10");

    const bounds = getClinicDayBounds("2030-03-10", NY);
    expect(bounds.start.toISOString()).toBe("2030-03-10T05:00:00.000Z");
    expect(bounds.end.toISOString()).toBe("2030-03-11T04:00:00.000Z");
    expect(bounds.end - bounds.start).toBe(23 * 60 * 60 * 1000);
  });

  it("converts New York slots to UTC on both sides of DST", () => {
    const winter = clinicLocalToUtc({ year: 2030, month: 3, day: 9, hour: 9 }, NY);
    const summer = clinicLocalToUtc({ year: 2030, month: 3, day: 11, hour: 9 }, NY);
    const fallBack = clinicLocalToUtc({ year: 2030, month: 11, day: 3, hour: 9 }, NY);
    expect(winter.toISOString()).toBe("2030-03-09T14:00:00.000Z");
    expect(summer.toISOString()).toBe("2030-03-11T13:00:00.000Z");
    expect(fallBack.toISOString()).toBe("2030-11-03T14:00:00.000Z");
    expect(isValidClinicSlot(summer, NY)).toBe(true);
    // 07:30Z is 03:30 in New York: outside clinic hours.
    expect(isValidClinicSlot(new Date("2030-03-11T07:30:00.000Z"), NY)).toBe(false);
  });

  it("refuses to run without a timezone", () => {
    expect(() => getClinicDateKey(new Date(), undefined)).toThrow(TypeError);
  });
});

describe("T24 ClinicConfig timezone", () => {
  it("defaults when no config exists and reads the stored zone otherwise", async () => {
    expect(await getClinicTimezone()).toBe(DEFAULT_TIMEZONE);
    await ClinicConfig.create({ timezone: NY });
    expect(await getClinicTimezone()).toBe(NY);
  });

  it("derives clinicLocalDateKey and validates slots in the configured zone", async () => {
    await ClinicConfig.create({ timezone: NY });
    // 2099-01-02 23:00 in New York is 2099-01-03T04:00Z: a Tunis-invalid hour.
    const late = new Date("2099-01-03T04:00:00.000Z");
    const bad = new Appointment({
      barcodeToken: "t24-bad",
      doctorId: new mongoose.Types.ObjectId(),
      patientProfileId: new mongoose.Types.ObjectId(),
      appointmentDateUtc: late,
    });
    await expect(bad.validate()).rejects.toThrow();

    // 09:00 New York (EST) on 2099-01-02 is 14:00Z.
    const ok = new Appointment({
      barcodeToken: "t24-ok",
      doctorId: new mongoose.Types.ObjectId(),
      patientProfileId: new mongoose.Types.ObjectId(),
      appointmentDateUtc: new Date("2099-01-02T14:00:00.000Z"),
    });
    await ok.validate();
    expect(ok.clinicLocalDateKey).toBe("2099-01-02");
  });

  it("changes the timezone while no appointment exists, with an audit entry", async () => {
    await ClinicConfig.create({});
    const actorId = new mongoose.Types.ObjectId();
    await setClinicTimezone({ timezone: NY, actorId });
    expect((await ClinicConfig.findOne().lean()).timezone).toBe(NY);
    expect(await getClinicTimezone()).toBe(NY);
    const entry = await AdminAuditLog.findOne({ action: "clinic.timezone" }).lean();
    expect(entry.meta).toMatchObject({ from: DEFAULT_TIMEZONE, to: NY });
  });

  it("refuses an unknown timezone with INVALID_TIMEZONE", async () => {
    await expect(setClinicTimezone({ timezone: "Mars/Olympus" }))
      .rejects.toMatchObject({ status: 400, code: "INVALID_TIMEZONE" });
    await expect(ClinicConfig.create({ timezone: "Mars/Olympus" })).rejects.toThrow();
  });

  it("refuses a change with TIMEZONE_LOCKED once an appointment exists", async () => {
    await ClinicConfig.create({});
    await Appointment.create({
      barcodeToken: "t24-locked",
      doctorId: new mongoose.Types.ObjectId(),
      patientProfileId: new mongoose.Types.ObjectId(),
      appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
    });
    await expect(setClinicTimezone({ timezone: NY }))
      .rejects.toMatchObject({ status: 409, code: "TIMEZONE_LOCKED" });
    expect((await ClinicConfig.findOne().lean()).timezone).toBe(DEFAULT_TIMEZONE);
    // Setting the same zone again is a no-op, not an error.
    await expect(setClinicTimezone({ timezone: DEFAULT_TIMEZONE })).resolves.toBeTruthy();
  });
});

describe("T24 GET /clinic/public", () => {
  it("returns the timezone and specialty mode without authentication", async () => {
    await ClinicConfig.create({ timezone: NY, specialtyMode: "multi" });
    const res = await request(createApp()).get("/clinic/public");
    expect(res.status).toBe(200);
    // T26 adds branding fields; their exact list is asserted in t26.test.js.
    expect(res.body.data.clinic).toMatchObject({
      timezone: NY,
      specialtyMode: "multi",
      defaultSpecialtyId: null,
    });
  });

  it("returns defaults on a fresh install", async () => {
    const res = await request(createApp()).get("/clinic/public");
    expect(res.status).toBe(200);
    expect(res.body.data.clinic.timezone).toBe(DEFAULT_TIMEZONE);
  });
});
