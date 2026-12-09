const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const DoctorAbsence = require("../models/DoctorAbsence");
const DoctorDayLock = require("../models/DoctorDayLock");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicClosure = require("../models/ClinicClosure");
const { createAppointment } = require("../controller/appointmentController");
const { createWalkIn } = require("../controller/walkInController");
const { bookAppointment } = require("../services/bookingService");

// 2099-01-05 is a Monday (weekday 1). Africa/Tunis is UTC+1 with no DST, so
// local 08:00 is 07:00Z. The doctor works Monday 08:00-12:00.
const DAY = "2099-01-05";
const local = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  const minutes = h * 60 + m - 60;
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return new Date(`${DAY}T${hh}:${mm}:00.000Z`);
};
const MONDAY_MORNING = [{ weekday: 1, start: "08:00", end: "12:00" }];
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

const run = async (handler, req) => {
  const res = fakeRes();
  await handler(req, res, (error) => {
    throw error;
  });
  return res;
};

const MINUTE_MS = 60 * 1000;
const overlapping = (appointments) => {
  const sorted = [...appointments].sort((a, b) => a.appointmentDateUtc - b.appointmentDateUtc);
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const prevEnd = prev.appointmentDateUtc.getTime() + prev.durationMinutes * MINUTE_MS;
    if (sorted[i].appointmentDateUtc.getTime() < prevEnd) return [prev, sorted[i]];
  }
  return null;
};

describe("T33 every booking path enforces availability", () => {
  let specialty;
  let doctor;
  let admin;
  let staff;

  const newProfile = async () =>
    (await PatientProfile.create({ firstName: `P${uid().slice(-6)}` }))._id.toString();

  const bookOnline = async (date, profileId) =>
    run(createAppointment, {
      body: {
        doctorId: doctor._id.toString(),
        appointmentDate: date.toISOString(),
        patientProfileId: profileId ?? (await newProfile()),
      },
      userId: admin._id,
      roles: admin.roles,
      user: admin,
    });

  const bookDirect = async (date) =>
    bookAppointment({
      actor: { userId: admin._id, roles: admin.roles, user: admin },
      doctorId: doctor._id.toString(),
      appointmentDate: date.toISOString(),
      patientProfileId: await newProfile(),
      notificationService: { sendAppointmentConfirmation: async () => {} },
    });

  beforeEach(async () => {
    specialty = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });
    doctor = await Doctor.create({
      fullName: "Dr Slots",
      specialtyId: specialty._id,
      weeklySchedule: MONDAY_MORNING,
    });
    admin = await User.create({
      name: "Admin",
      email: `a-${uid()}@example.com`,
      password: "x",
      roles: ["admin"],
    });
    staff = await User.create({
      name: "Staff",
      email: `s-${uid()}@example.com`,
      password: "x",
      roles: ["staff"],
      specialtyIds: [specialty._id],
    });
  });

  it("books a free slot, stores its duration and bumps the doctor's day lock", async () => {
    await Doctor.updateOne({ _id: doctor._id }, { slotDurationMinutes: 45 });
    const res = await bookOnline(local("08:45"));
    expect(res.statusCode).toBe(201);
    expect(res.body.data.appointment.durationMinutes).toBe(45);
    const lock = await DoctorDayLock.findOne({ doctorId: doctor._id, dateKey: DAY }).lean();
    expect(lock.version).toBe(1);
  });

  it.each([
    ["off the slot grid", () => local("08:10")],
    ["outside the doctor's schedule", () => local("12:00")],
    ["on a weekday the doctor does not work", () => new Date("2099-01-06T07:00:00.000Z")],
  ])("rejects a slot %s with SLOT_NOT_AVAILABLE", async (_label, date) => {
    const res = await bookOnline(date());
    expect(res.statusCode).toBe(409);
    expect(res.body.data.code).toBe("SLOT_NOT_AVAILABLE");
    await expect(Appointment.countDocuments()).resolves.toBe(0);
  });

  it("rejects a slot on a clinic closure or a doctor absence", async () => {
    await ClinicClosure.create({ dateKey: DAY, reason: "Holiday" });
    expect((await bookOnline(local("08:00"))).body.data.code).toBe("SLOT_NOT_AVAILABLE");
    await ClinicClosure.deleteMany({});
    await DoctorAbsence.create({ doctorId: doctor._id, startDate: DAY, endDate: DAY });
    expect((await bookOnline(local("08:00"))).body.data.code).toBe("SLOT_NOT_AVAILABLE");
  });

  it("rejects a slot that overlaps a longer appointment booked before a duration change", async () => {
    await Doctor.updateOne({ _id: doctor._id }, { slotDurationMinutes: 60 });
    expect((await bookOnline(local("08:00"))).statusCode).toBe(201);
    await Doctor.updateOne({ _id: doctor._id }, { slotDurationMinutes: 30 });
    const res = await bookOnline(local("08:30"));
    expect(res.statusCode).toBe(409);
    expect(res.body.data.code).toBe("SLOT_NOT_AVAILABLE");
    expect((await bookOnline(local("09:00"))).statusCode).toBe(201);
  });

  it("walk-ins go through the same check", async () => {
    const walkIn = (date) =>
      run(createWalkIn, {
        body: { doctorId: doctor._id.toString(), appointmentDate: date.toISOString(), firstName: "Walk" },
        userId: staff._id,
        roles: staff.roles,
        user: staff,
      });
    const refused = await walkIn(local("07:30"));
    expect(refused.statusCode).toBe(409);
    expect(refused.body.data.code).toBe("SLOT_NOT_AVAILABLE");
    // The new profile is created in the same transaction, so nothing is left behind.
    await expect(PatientProfile.countDocuments({ firstName: "Walk" })).resolves.toBe(0);
    expect((await walkIn(local("08:00"))).statusCode).toBe(201);
  });

  it("20 parallel bookings for the same slot give exactly one 201", async () => {
    const profiles = await Promise.all(Array.from({ length: 20 }, () => newProfile()));
    const results = await Promise.all(profiles.map((id) => bookOnline(local("09:00"), id)));
    const created = results.filter((res) => res.statusCode === 201);
    expect(created).toHaveLength(1);
    for (const res of results.filter((r) => r.statusCode !== 201)) {
      expect(res.statusCode).toBe(409);
      expect(["SLOT_NOT_AVAILABLE", "SLOT_BOOKED"]).toContain(res.body.data.code);
    }
    await expect(
      Appointment.countDocuments({ doctorId: doctor._id, occupiesSlot: true })
    ).resolves.toBe(1);
  }, 60000);

  it("parallel bookings with different durations never overlap", async () => {
    // Every quarter hour is a start on the 15, 30 or 45 minute grid. The
    // doctor's duration flips while the bookings run, so the transactions
    // slice with different lengths.
    const starts = [];
    for (let minutes = 8 * 60; minutes < 12 * 60; minutes += 15) {
      starts.push(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
    }
    const durations = [45, 30, 15, 60, 45, 30];
    const flips = (async () => {
      for (const slotDurationMinutes of durations) {
        await Doctor.updateOne({ _id: doctor._id }, { slotDurationMinutes });
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    })();
    const bookings = starts.flatMap((start) => [bookDirect(local(start)), bookDirect(local(start))]);
    const settled = await Promise.allSettled([flips, ...bookings]);

    for (const outcome of settled.slice(1)) {
      if (outcome.status === "rejected") {
        expect(["SLOT_NOT_AVAILABLE", "SLOT_BOOKED"]).toContain(outcome.reason.code);
      }
    }
    const occupying = await Appointment.find({ doctorId: doctor._id, occupiesSlot: true }).lean();
    expect(occupying.length).toBeGreaterThan(0);
    expect(overlapping(occupying)).toBeNull();
  }, 60000);
});
