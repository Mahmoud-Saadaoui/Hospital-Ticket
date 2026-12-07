const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const { getWorkspace, getAdminAppointments } = require("../controller/workspaceController");
const appointmentRoutes = require("../routes/appointmentRoutes");

const uid = () => new mongoose.Types.ObjectId().toString();
// Africa/Tunis is UTC+1: 08:00Z is 09:00 local on 2099-01-02.
const DAY = "2099-01-02";
const at = (hour, day = DAY) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00.000Z`);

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

const call = async (handler, user, query = {}) => {
  const res = fakeRes();
  await handler({ user, query }, res, (error) => {
    throw error;
  });
  return res;
};

describe("T06 workspace API", () => {
  let cardio;
  let derma;
  let cardioDoctor;
  let dermaDoctor;
  let staff;
  let admin;
  let karim;
  let amal;

  const book = (overrides) =>
    Appointment.create({
      barcode: `TOKEN-${uid()}`,
      doctor: cardioDoctor._id,
      doctorId: cardioDoctor._id,
      specialtyId: cardio._id,
      patientProfileId: karim._id,
      appointmentDate: at(8),
      ...overrides,
    });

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
    dermaDoctor = await Doctor.create({
      fullName: "Dr Skin",
      specialtyId: derma._id,
      email: `skin-${uid()}@example.com`,
      phone: "+21655000222",
    });
    const make = (name, roles, extra = {}) =>
      User.create({ name, email: `${name}-${uid()}@example.com`, password: "x", roles, ...extra });
    staff = await make("staff", ["staff"], { specialtyIds: [cardio._id] });
    admin = await make("admin", ["admin"]);
    karim = await PatientProfile.create({
      firstName: "Karim",
      lastName: "Ben Ali",
      phone: "+21622123456",
      email: "karim@example.com",
    });
    amal = await PatientProfile.create({
      firstName: "Amal",
      lastName: "Trabelsi",
      phone: "+21698765432",
    });
  });

  it("returns 200 with empty items, zero counts and pagination when nothing matches", async () => {
    const res = await call(getWorkspace, staff, {});
    expect(res.statusCode).toBe(200);
    expect(res.body.data.items).toEqual([]);
    expect(res.body.data.counts).toEqual({
      booked: 0,
      checked_in: 0,
      completed: 0,
      cancelled: 0,
      no_show: 0,
      total: 0,
    });
    expect(res.body.data.pagination).toMatchObject({ page: 1, total: 0, totalPages: 0 });
  });

  it("limits staff to their specialties, including legacy rows without specialtyId", async () => {
    await book({});
    await book({ specialtyId: null, doctorId: null, appointmentDate: at(9) });
    await book({
      doctor: dermaDoctor._id,
      doctorId: dermaDoctor._id,
      specialtyId: derma._id,
      patientProfileId: amal._id,
    });

    const staffRes = await call(getWorkspace, staff, {});
    expect(staffRes.body.data.items).toHaveLength(2);
    expect(staffRes.body.data.items.every((item) => item.doctor.fullName === "Dr Heart")).toBe(true);

    const adminRes = await call(getWorkspace, admin, {});
    expect(adminRes.body.data.items).toHaveLength(3);
  });

  it("refuses a specialty filter outside the staff scope", async () => {
    const res = await call(getWorkspace, staff, { specialtyId: String(derma._id) });
    expect(res.statusCode).toBe(403);
    expect(res.body.data.code).toBe("WRONG_DEPARTMENT");
  });

  it("lets staff see everything in a single-specialty clinic", async () => {
    await ClinicConfig.updateOne({}, { specialtyMode: "single" });
    await book({ doctor: dermaDoctor._id, doctorId: dermaDoctor._id, specialtyId: derma._id });
    const res = await call(getWorkspace, staff, {});
    expect(res.body.data.items).toHaveLength(1);
  });

  it("filters by date, doctor and status; counts ignore the status filter", async () => {
    await book({ status: "booked" });
    await book({ status: "checked_in", appointmentDate: at(9), patientProfileId: amal._id });
    await book({ status: "booked", appointmentDate: at(8, "2099-01-03") });
    await book({
      doctor: dermaDoctor._id,
      doctorId: dermaDoctor._id,
      specialtyId: derma._id,
      patientProfileId: amal._id,
    });

    const res = await call(getWorkspace, admin, {
      date: DAY,
      doctorId: String(cardioDoctor._id),
      status: "checked_in",
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].status).toBe("checked_in");
    expect(res.body.data.counts).toMatchObject({ booked: 1, checked_in: 1, total: 2 });
    expect(res.body.data.pagination.total).toBe(1);
  });

  it("searches by patient name, phone digits and barcode token", async () => {
    const karimAppointment = await book({ barcode: "TOKEN-KARIM-1" });
    await book({ patientProfileId: amal._id, appointmentDate: at(9) });

    const byName = await call(getWorkspace, admin, { q: "ben ali" });
    expect(byName.body.data.items.map((item) => String(item._id))).toEqual([
      String(karimAppointment._id),
    ]);

    const byPhone = await call(getWorkspace, admin, { q: "22 123 456" });
    expect(byPhone.body.data.items).toHaveLength(1);
    expect(byPhone.body.data.items[0].patient.name).toBe("Karim Ben Ali");

    const byToken = await call(getWorkspace, admin, { q: "TOKEN-KARIM-1" });
    expect(byToken.body.data.items).toHaveLength(1);

    const regexChars = await call(getWorkspace, admin, { q: ".*" });
    expect(regexChars.statusCode).toBe(200);
    expect(regexChars.body.data.items).toEqual([]);
  });

  it("paginates in time order for a given day", async () => {
    for (const hour of [10, 8, 9]) await book({ appointmentDate: at(hour), status: "completed" });
    const first = await call(getWorkspace, admin, { date: DAY, page: "1", limit: "2" });
    const second = await call(getWorkspace, admin, { date: DAY, page: "2", limit: "2" });
    expect(first.body.data.items.map((item) => new Date(item.appointmentDate).getUTCHours())).toEqual([8, 9]);
    expect(second.body.data.items).toHaveLength(1);
    expect(first.body.data.pagination).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
  });

  it("returns names and a masked phone, never email or full phone numbers", async () => {
    await book({});
    const res = await call(getWorkspace, staff, {});
    const [item] = res.body.data.items;
    expect(item.patient).toMatchObject({ name: "Karim Ben Ali", phone: "********456" });
    expect(item.specialty.name).toMatchObject({ en: "Cardiology" });
    const serialized = JSON.stringify(res.body.data);
    expect(serialized).not.toContain("karim@example.com");
    expect(serialized).not.toContain("21622123456");
    expect(serialized).not.toContain("21655000111");
    expect(serialized).not.toContain("barcodeImage");
  });

  it.each([
    [{ date: "02/01/2099" }],
    [{ status: "unknown" }],
    [{ doctorId: "not-an-id" }],
    [{ page: "0" }],
    [{ limit: "abc" }],
  ])("rejects invalid query %o with VALIDATION_ERROR", async (query) => {
    const res = await call(getWorkspace, admin, query);
    expect(res.statusCode).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
  });

  it("GET / is an admin alias that also returns `appointments`", async () => {
    await book({});
    const res = await call(getAdminAppointments, admin, {});
    expect(res.statusCode).toBe(200);
    expect(res.body.data.appointments).toEqual(res.body.data.items);
    expect(res.body.data.counts.total).toBe(1);
  });

  it("registers /workspace with no GET /:id to shadow it (removed in T07) and blocks patients", async () => {
    const paths = appointmentRoutes.stack
      .filter((entry) => entry.route?.methods.get)
      .map((entry) => entry.route.path);
    expect(paths).toContain("/workspace");
    expect(paths).not.toContain("/:id");

    const layer = appointmentRoutes.stack.find(
      (entry) => entry.route?.path === "/workspace" && entry.route.methods.get
    );
    const roleGuard = layer.route.stack[0].handle;
    const patient = await User.create({
      name: "patient",
      email: `patient-${uid()}@example.com`,
      password: "x",
      roles: ["patient"],
    });
    const res = fakeRes();
    let passed = false;
    await roleGuard({ user: patient, roles: ["patient"] }, res, () => {
      passed = true;
    });
    expect(passed).toBe(false);
    expect(res.statusCode).toBe(403);
  });
});
