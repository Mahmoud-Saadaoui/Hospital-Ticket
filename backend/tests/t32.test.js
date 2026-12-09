const request = require("supertest");
const mongoose = require("mongoose");
const Specialty = require("../models/Specialty");
const Doctor = require("../models/Doctor");
const DoctorAbsence = require("../models/DoctorAbsence");
const ClinicClosure = require("../models/ClinicClosure");
const ClinicConfig = require("../models/ClinicConfig");
const Appointment = require("../models/Appointment");
const { createApp } = require("../app");
const { invalidateClinicConfigCache } = require("../services/clinicConfigService");
const { computeSlots, getDoctorAvailability } = require("../services/availabilityService");
const { defaultWeeklyHours } = require("../config/clinic");

const SECRET = "x".repeat(40);
const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

beforeEach(() => invalidateClinicConfigCache());

// 2030-01-07 is a Monday (weekday 1). Africa/Tunis is UTC+1 with no DST.
const MONDAY = "2030-01-07";
const allDay = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  closed: false,
  open: "00:00",
  close: "23:59",
}));
const base = {
  dateKeys: [MONDAY],
  timeZone: "Africa/Tunis",
  weeklyHours: defaultWeeklyHours(),
  schedule: [{ weekday: 1, start: "08:00", end: "10:00" }],
  durationMinutes: 30,
};
const labels = (days) => days.map((day) => day.slots.map((slot) => slot.label));
const starts = (days) => days.map((day) => day.slots.map((slot) => slot.start));

describe("T32 computeSlots (table-driven)", () => {
  const cases = [
    {
      name: "slices the doctor's interval in clinic-local time",
      input: {},
      labels: [["08:00", "08:30", "09:00", "09:30"]],
    },
    {
      name: "a weekday the clinic is closed has no slots",
      input: {
        weeklyHours: defaultWeeklyHours().map((d) =>
          d.weekday === 1 ? { weekday: 1, closed: true, open: null, close: null } : d
        ),
      },
      labels: [[]],
    },
    {
      name: "a clinic closure has no slots",
      input: { closedDateKeys: new Set([MONDAY]) },
      labels: [[]],
    },
    {
      name: "a doctor absence has no slots",
      input: { absences: [{ startDate: "2030-01-05", endDate: MONDAY }] },
      labels: [[]],
    },
    {
      name: "a weekday the doctor does not work has no slots",
      input: { schedule: [{ weekday: 2, start: "08:00", end: "10:00" }] },
      labels: [[]],
    },
    {
      name: "the doctor's interval is cut to the clinic hours",
      input: { schedule: [{ weekday: 1, start: "07:00", end: "09:00" }] },
      labels: [["08:00", "08:30"]],
    },
    {
      name: "the duration override drives slicing; a partial last slot is dropped",
      input: { durationMinutes: 45 },
      labels: [["08:00", "08:45"]],
    },
    {
      name: "several intervals per weekday",
      input: {
        schedule: [
          { weekday: 1, start: "14:00", end: "15:00" },
          { weekday: 1, start: "08:00", end: "09:00" },
        ],
      },
      labels: [["08:00", "08:30", "14:00", "14:30"]],
    },
    {
      name: "past slots and the lead time are removed",
      // 08:00Z is 09:00 in Tunis.
      input: { notBefore: new Date("2030-01-07T08:00:00Z") },
      labels: [["09:00", "09:30"]],
    },
    {
      name: "an occupied slot is removed",
      input: { occupied: [{ start: new Date("2030-01-07T08:00:00Z"), durationMinutes: 30 }] },
      labels: [["08:00", "08:30", "09:30"]],
    },
    {
      name: "overlap aware: a longer appointment blocks every slot it covers",
      input: { occupied: [{ start: new Date("2030-01-07T07:00:00Z"), durationMinutes: 60 }] },
      labels: [["09:00", "09:30"]],
    },
    {
      name: "overlap aware: an off-grid appointment blocks both neighbours",
      input: { occupied: [{ start: new Date("2030-01-07T07:15:00Z"), durationMinutes: 30 }] },
      labels: [["09:00", "09:30"]],
    },
    {
      name: "an appointment without a stored duration counts as 30 minutes",
      input: { occupied: [{ start: new Date("2030-01-07T07:30:00Z") }] },
      labels: [["08:00", "09:00", "09:30"]],
    },
  ];

  it.each(cases)("$name", ({ input, labels: expected }) => {
    expect(labels(computeSlots({ ...base, ...input }))).toEqual(expected);
  });

  it("returns ISO UTC starts", () => {
    expect(starts(computeSlots(base))).toEqual([
      [
        "2030-01-07T07:00:00.000Z",
        "2030-01-07T07:30:00.000Z",
        "2030-01-07T08:00:00.000Z",
        "2030-01-07T08:30:00.000Z",
      ],
    ]);
  });

  // America/New_York: DST starts 2030-03-10 (Sunday) at 02:00 -> 03:00.
  // Europe/Paris: DST ends 2030-10-27 (Sunday) at 03:00 -> 02:00.
  const dstCases = [
    {
      name: "New York, the day before DST starts (UTC-5)",
      timeZone: "America/New_York",
      date: "2030-03-09",
      schedule: [{ weekday: 6, start: "09:00", end: "10:00" }],
      starts: ["2030-03-09T14:00:00.000Z", "2030-03-09T14:30:00.000Z"],
    },
    {
      name: "New York, the day DST starts (UTC-4)",
      timeZone: "America/New_York",
      date: "2030-03-10",
      schedule: [{ weekday: 0, start: "09:00", end: "10:00" }],
      starts: ["2030-03-10T13:00:00.000Z", "2030-03-10T13:30:00.000Z"],
    },
    {
      name: "New York, local times skipped by DST are not offered",
      timeZone: "America/New_York",
      date: "2030-03-10",
      schedule: [{ weekday: 0, start: "01:30", end: "03:30" }],
      // 01:30 EST, then 02:00 and 02:30 do not exist, then 03:00 EDT.
      starts: ["2030-03-10T06:30:00.000Z", "2030-03-10T07:00:00.000Z"],
    },
    {
      name: "Paris, the day before DST ends (UTC+2)",
      timeZone: "Europe/Paris",
      date: "2030-10-26",
      schedule: [{ weekday: 6, start: "09:00", end: "09:30" }],
      starts: ["2030-10-26T07:00:00.000Z"],
    },
    {
      name: "Paris, the day DST ends (UTC+1)",
      timeZone: "Europe/Paris",
      date: "2030-10-27",
      schedule: [{ weekday: 0, start: "09:00", end: "09:30" }],
      starts: ["2030-10-27T08:00:00.000Z"],
    },
  ];

  it.each(dstCases)("$name", ({ timeZone, date, schedule, starts: expected }) => {
    const days = computeSlots({
      ...base,
      timeZone,
      dateKeys: [date],
      weeklyHours: allDay,
      schedule,
    });
    expect(starts(days)).toEqual([expected]);
  });
});

const createSpecialty = (active = true) =>
  Specialty.create({
    name: { fr: "Cardio", en: "Cardio", ar: "قلب" },
    key: `s-${uid()}`,
    active,
  });

const createDoctor = async (extra = {}) => {
  const specialty = extra.specialty || (await createSpecialty());
  return Doctor.create({
    fullName: "Dr Slot",
    specialtyId: specialty._id,
    weeklySchedule: [{ weekday: 1, start: "08:00", end: "10:00" }],
    ...extra,
  });
};

const book = (doctorId, isoUtc, extra = {}) =>
  Appointment.create({
    barcodeToken: `t32-${uid()}`,
    doctorId,
    patientProfileId: new mongoose.Types.ObjectId(),
    appointmentDateUtc: new Date(isoUtc),
    ...extra,
  });

const getAvailability = (doctorId, query) =>
  request(createApp()).get(`/doctor/${doctorId}/availability`).query(query);

describe("T32 GET /doctor/:id/availability", () => {
  it("is public and returns {days:[{date, slots:[{start, label}]}]}", async () => {
    const doctor = await createDoctor();
    const res = await getAvailability(doctor._id, { from: MONDAY, to: "2030-01-08" });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      days: [
        {
          date: MONDAY,
          slots: [
            { start: "2030-01-07T07:00:00.000Z", label: "08:00" },
            { start: "2030-01-07T07:30:00.000Z", label: "08:30" },
            { start: "2030-01-07T08:00:00.000Z", label: "09:00" },
            { start: "2030-01-07T08:30:00.000Z", label: "09:30" },
          ],
        },
        { date: "2030-01-08", slots: [] },
      ],
    });
  });

  it("applies closures, absences, the duration override and occupied slots", async () => {
    const doctor = await createDoctor({
      weeklySchedule: [
        { weekday: 1, start: "08:00", end: "10:00" },
        { weekday: 2, start: "08:00", end: "10:00" },
        { weekday: 3, start: "08:00", end: "10:00" },
        { weekday: 4, start: "08:00", end: "10:00" },
      ],
      slotDurationMinutes: 60,
    });
    await ClinicClosure.create({ dateKey: "2030-01-08" });
    await DoctorAbsence.create({ doctorId: doctor._id, startDate: "2030-01-09", endDate: "2030-01-09" });
    await book(doctor._id, "2030-01-10T07:30:00Z"); // 08:30 local, overlaps 08:00-09:00
    await book(doctor._id, "2030-01-07T08:00:00Z", { status: "cancelled" }); // frees its slot
    await book(new mongoose.Types.ObjectId(), "2030-01-07T07:00:00Z"); // another doctor

    const res = await getAvailability(doctor._id, { from: MONDAY, to: "2030-01-10" });

    expect(res.status).toBe(200);
    expect(labels(res.body.data.days)).toEqual([["08:00", "09:00"], [], [], ["09:00"]]);
  });

  it("uses the clinic default duration and the clinic lead time", async () => {
    await ClinicConfig.create({ defaultSlotDurationMinutes: 20, minBookingLeadMinutes: 60 });
    const doctor = await createDoctor();

    // now = 07:10 local; lead 60 min -> first slot at or after 08:10 local.
    const { days } = await getDoctorAvailability({
      doctorId: doctor._id,
      from: MONDAY,
      to: MONDAY,
      now: new Date("2030-01-07T06:10:00Z"),
    });
    expect(labels(days)).toEqual([["08:20", "08:40", "09:00", "09:20", "09:40"]]);
  });

  it("past days have no slots", async () => {
    const doctor = await createDoctor();
    const res = await getAvailability(doctor._id, { from: "2020-01-06", to: "2020-01-06" });
    expect(res.status).toBe(200);
    expect(res.body.data.days).toEqual([{ date: "2020-01-06", slots: [] }]);
  });

  it("a suspended doctor or an inactive specialty has no slots", async () => {
    const suspended = await createDoctor({ status: "suspended" });
    const inactive = await createDoctor({ specialty: await createSpecialty(false) });
    for (const doctor of [suspended, inactive]) {
      const res = await getAvailability(doctor._id, { from: MONDAY, to: MONDAY });
      expect(res.status).toBe(200);
      expect(res.body.data.days).toEqual([{ date: MONDAY, slots: [] }]);
    }
  });

  it("returns 404 for an unknown doctor and 400 for a bad id", async () => {
    const missing = await getAvailability(new mongoose.Types.ObjectId(), { from: MONDAY, to: MONDAY });
    expect(missing.status).toBe(404);
    expect(missing.body.data.code).toBe("DOCTOR_NOT_FOUND");

    const badId = await getAvailability("not-an-id", { from: MONDAY, to: MONDAY });
    expect(badId.status).toBe(400);
  });

  it.each([
    ["missing dates", {}],
    ["an invalid date", { from: "2030-02-30", to: "2030-03-01" }],
    ["to before from", { from: "2030-01-08", to: MONDAY }],
    ["more than 31 days", { from: "2030-01-01", to: "2030-02-01" }],
  ])("rejects %s with VALIDATION_ERROR", async (_name, query) => {
    const doctor = await createDoctor();
    const res = await getAvailability(doctor._id, query);
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
  });

  it("accepts exactly 31 days", async () => {
    const doctor = await createDoctor();
    const res = await getAvailability(doctor._id, { from: "2030-01-01", to: "2030-01-31" });
    expect(res.status).toBe(200);
    expect(res.body.data.days).toHaveLength(31);
  });
});
