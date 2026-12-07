const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const { getMyAppointments } = require("../controller/appointmentController");
const { listMyAppointments } = require("../services/appointmentService");
const appointmentRoutes = require("../routes/appointmentRoutes");

const uid = () => new mongoose.Types.ObjectId().toString();
const HOUR = 60 * 60 * 1000;
// Valid clinic slots (08:00Z is 09:00 in Africa/Tunis).
const NOW = new Date("2099-01-05T07:00:00.000Z");
const slot = (day, hour = 8) =>
  new Date(`2099-01-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00.000Z`);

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

describe("T07 patient my appointments", () => {
  let doctor;
  let patientUser;
  let profile;
  let otherProfile;
  let staff;

  const book = (overrides) =>
    Appointment.create({
      barcode: `TOKEN-${uid()}`,
      barcodeImages: { code128: "data:image/png;base64,C", qr: "data:image/png;base64,QR" },
      doctor: doctor._id,
      doctorId: doctor._id,
      specialtyId: doctor.specialtyId,
      patientProfileId: profile._id,
      appointmentDate: slot(10),
      ...overrides,
    });

  beforeEach(async () => {
    const specialty = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });
    doctor = await Doctor.create({
      fullName: "Dr Heart",
      specialtyId: specialty._id,
      email: `heart-${uid()}@example.com`,
      phone: "+21655000111",
    });
    patientUser = await User.create({
      name: "karim",
      email: `karim-${uid()}@example.com`,
      password: "x",
      roles: ["patient"],
    });
    staff = await User.create({
      name: "staff",
      email: `staff-${uid()}@example.com`,
      password: "x",
      roles: ["staff"],
    });
    profile = await PatientProfile.create({
      firstName: "Karim",
      lastName: "Ben Ali",
      phone: "+21622123456",
      userId: patientUser._id,
    });
    otherProfile = await PatientProfile.create({ firstName: "Amal", phone: "+21698765432" });
  });

  it("lists appointments by the user's patient profile, including ones booked by staff", async () => {
    await book({ bookedByUserId: staff._id, source: "walk_in" });
    await book({ patientProfileId: otherProfile._id, appointmentDate: slot(11) });
    // Legacy row keyed only by user id is not part of the profile query.
    await book({ patientProfileId: null, patient: patientUser._id, appointmentDate: slot(12) });

    const res = fakeRes();
    await getMyAppointments({ userId: patientUser._id }, res);

    expect(res.statusCode).toBe(200);
    const { upcoming, past } = res.body.data;
    expect(upcoming).toHaveLength(1);
    expect(past).toHaveLength(0);
    expect(upcoming[0].source).toBe("walk_in");
    expect(upcoming[0].doctor.fullName).toBe("Dr Heart");
    expect(upcoming[0].barcodeImages.qr).toBe("data:image/png;base64,QR");
    expect(upcoming[0].status).toBe("booked");
  });

  it("returns empty lists (not 404) when the user has no profile or no appointments", async () => {
    const res = fakeRes();
    await getMyAppointments({ userId: staff._id }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.data).toMatchObject({ upcoming: [], past: [] });
  });

  it("splits upcoming and past, sorted, and flags cancel only before the cutoff", async () => {
    await ClinicConfig.create({ cancellationCutoffHours: 24 });
    const far = await book({ appointmentDate: slot(10) });
    const soon = await book({ appointmentDate: slot(5, 9) }); // 2h after NOW
    const checkedIn = await book({ appointmentDate: slot(4, 9), status: "checked_in" });
    const done = await book({ appointmentDate: slot(2), status: "completed" });
    const cancelled = await book({ appointmentDate: slot(3), status: "cancelled" });
    const missed = await book({ appointmentDate: slot(4), status: "no_show" });

    const { upcoming, past, cancellationCutoffHours } = await listMyAppointments({
      userId: patientUser._id,
      now: NOW,
    });

    expect(cancellationCutoffHours).toBe(24);
    expect(upcoming.map((a) => String(a._id))).toEqual(
      [checkedIn, soon, far].map((a) => String(a._id))
    );
    expect(past.map((a) => String(a._id))).toEqual(
      [missed, cancelled, done].map((a) => String(a._id))
    );
    const byId = Object.fromEntries([...upcoming, ...past].map((a) => [String(a._id), a]));
    expect(byId[far._id].canCancel).toBe(true);
    expect(byId[soon._id].canCancel).toBe(false);
    expect(byId[checkedIn._id].canCancel).toBe(false);
    expect(byId[cancelled._id].canCancel).toBe(false);
    expect(slot(5, 9).getTime() - NOW.getTime()).toBeLessThan(24 * HOUR);
  });

  it("does not leak other patients' data or internal fields", async () => {
    await book({ bookedByUserId: staff._id });
    const { upcoming } = await listMyAppointments({ userId: patientUser._id, now: NOW });
    expect(upcoming[0]).not.toHaveProperty("patientProfileId");
    expect(upcoming[0]).not.toHaveProperty("bookedByUserId");
    expect(upcoming[0].doctor).not.toHaveProperty("email");
    expect(upcoming[0].doctor).not.toHaveProperty("phone");
  });

  it("exposes GET /mine for patients and removes the old GET /:id lookup", () => {
    const routes = appointmentRoutes.stack
      .filter((layer) => layer.route)
      .map((layer) => ({ path: layer.route.path, methods: layer.route.methods }));
    expect(routes.some((r) => r.path === "/mine" && r.methods.get)).toBe(true);
    expect(routes.some((r) => r.path === "/:id" && r.methods.get)).toBe(false);
  });
});
