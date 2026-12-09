const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const ClinicConfig = require("../models/ClinicConfig");
const {
  transitionAppointmentStatus,
  cancelAppointment,
} = require("../services/appointmentService");
const { cancelAppointments } = require("../controller/appointmentController");
const appointmentRoutes = require("../routes/appointmentRoutes");

// Africa/Tunis is UTC+1: 2099-01-02 08:00 local is 07:00Z.
const START = new Date("2099-01-02T07:00:00.000Z");
const HOUR = 60 * 60 * 1000;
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

describe("T03 atomic transitions and cancel endpoint", () => {
  let specialty;
  let otherSpecialty;
  let doctor;
  let otherDoctor;
  let staff;
  let admin;
  let owner;
  let stranger;
  let ownerProfile;

  const actorOf = (user) => ({ userId: user._id, roles: user.roles, user });

  const createAppointment = (overrides = {}) =>
    Appointment.create({
      barcodeToken: `T03-${uid()}`,
      doctorId: doctor._id,
      specialtyId: specialty._id,
      patientProfileId: ownerProfile._id,
      appointmentDateUtc: START,
      ...overrides,
    });

  beforeEach(async () => {
    await ClinicConfig.create({ specialtyMode: "multi" });
    specialty = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });
    otherSpecialty = await Specialty.create({
      key: `derm-${uid()}`,
      name: { fr: "Dermatologie", en: "Dermatology", ar: "الأمراض الجلدية" },
    });
    doctor = await Doctor.create({
      fullName: "Dr In Scope",
      specialtyId: specialty._id,
      email: `d-${uid()}@example.com`,
      phone: `+2165${Math.floor(Math.random() * 1e7)}`,
    });
    otherDoctor = await Doctor.create({
      fullName: "Dr Out Of Scope",
      specialtyId: otherSpecialty._id,
      email: `d-${uid()}@example.com`,
      phone: `+2169${Math.floor(Math.random() * 1e7)}`,
    });
    const make = (name, roles, extra = {}) =>
      User.create({ name, email: `${name}-${uid()}@example.com`, password: "x", roles, ...extra });
    staff = await make("staff", ["staff"], { specialtyIds: [specialty._id] });
    admin = await make("admin", ["admin"]);
    owner = await make("owner", ["patient"]);
    stranger = await make("stranger", ["patient"]);
    ownerProfile = await PatientProfile.create({
      firstName: "Linked",
      lastName: "Owner",
      userId: owner._id,
    });
  });

  it("transitions with a conditional update and writes the audit", async () => {
    const appointment = await createAppointment();
    const result = await transitionAppointmentStatus({
      appointmentId: appointment._id,
      toStatus: "cancelled",
      actorUserId: admin._id,
      reason: "test",
    });
    expect(result.status).toBe("cancelled");
    expect(result.occupiesSlot).toBe(false);
    expect(result.cancelReason).toBe("test");
    const audits = await AppointmentStatusAudit.find({ appointmentId: appointment._id });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ fromStatus: "booked", toStatus: "cancelled" });
  });

  it("two concurrent cancels produce exactly one audit", async () => {
    const appointment = await createAppointment();
    const attempt = () =>
      transitionAppointmentStatus({
        appointmentId: appointment._id,
        toStatus: "cancelled",
        actorUserId: admin._id,
      });
    const results = await Promise.allSettled([attempt(), attempt()]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.code).toBe("INVALID_STATUS_TRANSITION");
    await expect(
      AppointmentStatusAudit.countDocuments({ appointmentId: appointment._id })
    ).resolves.toBe(1);
  });

  it("rolls back the status when the audit cannot be written", async () => {
    const appointment = await createAppointment();
    await expect(
      transitionAppointmentStatus({
        appointmentId: appointment._id,
        toStatus: "cancelled",
        source: "not-a-valid-source",
      })
    ).rejects.toThrow();
    const reloaded = await Appointment.findById(appointment._id).lean();
    expect(reloaded.status).toBe("booked");
  });

  it("owner cancels before the cutoff, with an optional reason", async () => {
    const appointment = await createAppointment();
    const result = await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(owner),
      reason: "  Empêchement  ",
      now: new Date(START.getTime() - 25 * HOUR),
    });
    expect(result.status).toBe("cancelled");
    expect(result.cancelReason).toBe("Empêchement");
    expect(String(result.cancelledBy)).toBe(String(owner._id));
  });

  it("ownership comes only from the patient profile's account", async () => {
    const walkIn = await PatientProfile.create({ firstName: "Walk", lastName: "In" });
    const appointment = await createAppointment({ patientProfileId: walkIn._id });
    await expect(
      cancelAppointment({
        appointmentId: appointment._id,
        actor: actorOf(owner),
        now: new Date(START.getTime() - 48 * HOUR),
      })
    ).rejects.toMatchObject({ code: "CANNOT_CANCEL_APPOINTMENT", status: 403 });
  });

  it("owner after the cutoff gets CANCELLATION_CUTOFF_PASSED", async () => {
    const appointment = await createAppointment();
    await expect(
      cancelAppointment({
        appointmentId: appointment._id,
        actor: actorOf(owner),
        now: new Date(START.getTime() - 23 * HOUR),
      })
    ).rejects.toMatchObject({ code: "CANCELLATION_CUTOFF_PASSED", status: 409 });
    await expect(Appointment.findById(appointment._id).lean()).resolves.toMatchObject({
      status: "booked",
    });
  });

  it("uses the clinic cancellationCutoffHours setting", async () => {
    await ClinicConfig.updateOne({ singletonKey: "default" }, { cancellationCutoffHours: 2 });
    const appointment = await createAppointment();
    const result = await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(owner),
      now: new Date(START.getTime() - 3 * HOUR),
    });
    expect(result.status).toBe("cancelled");
  });

  it("another patient gets CANNOT_CANCEL_APPOINTMENT", async () => {
    const appointment = await createAppointment();
    await expect(
      cancelAppointment({
        appointmentId: appointment._id,
        actor: actorOf(stranger),
        now: new Date(START.getTime() - 48 * HOUR),
      })
    ).rejects.toMatchObject({ code: "CANNOT_CANCEL_APPOINTMENT", status: 403 });
  });

  it("staff in scope cancels even after the cutoff", async () => {
    const appointment = await createAppointment();
    const result = await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(staff),
      now: new Date(START.getTime() - HOUR),
    });
    expect(result.status).toBe("cancelled");
  });

  it("staff out of scope gets WRONG_DEPARTMENT", async () => {
    const appointment = await createAppointment({
      doctorId: otherDoctor._id,
      specialtyId: otherSpecialty._id,
    });
    await expect(
      cancelAppointment({ appointmentId: appointment._id, actor: actorOf(staff) })
    ).rejects.toMatchObject({ code: "WRONG_DEPARTMENT", status: 403 });
  });

  it("admin cancels any appointment at any time", async () => {
    const appointment = await createAppointment({
      doctorId: otherDoctor._id,
      specialtyId: otherSpecialty._id,
    });
    const result = await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(admin),
      now: new Date(START.getTime() + HOUR),
    });
    expect(result.status).toBe("cancelled");
  });

  it("controller maps errors to fail() responses", async () => {
    const appointment = await createAppointment({ status: "completed", occupiesSlot: false });
    const call = async (id, user, body = {}) => {
      const res = fakeRes();
      await cancelAppointments(
        { params: { id: String(id) }, body, userId: user._id, roles: user.roles, user },
        res
      );
      return res;
    };

    const invalid = await call(appointment._id, admin);
    expect(invalid.statusCode).toBe(409);
    expect(invalid.body.data.code).toBe("INVALID_STATUS_TRANSITION");

    const missing = await call(uid(), admin);
    expect(missing.statusCode).toBe(404);
    expect(missing.body.data.code).toBe("APPOINTMENT_NOT_FOUND");

    const badReason = await call(appointment._id, admin, { reason: 42 });
    expect(badReason.statusCode).toBe(400);
    expect(badReason.body.data.code).toBe("VALIDATION_ERROR");

    const booked = await createAppointment();
    const ok = await call(booked._id, admin, { reason: "Clinic closed" });
    expect(ok.statusCode).toBe(200);
    expect(ok.body.data.appointment.status).toBe("cancelled");
  });

  it("POST /:id/cancel exists and DELETE /:id uses the same handler", () => {
    const find = (path, method) =>
      appointmentRoutes.stack.find(
        (layer) => layer.route?.path === path && layer.route.methods[method]
      );
    const post = find("/:id/cancel", "post");
    const del = find("/:id", "delete");
    expect(post).toBeTruthy();
    expect(del).toBeTruthy();
    const handlerCount = (layer) => layer.route.stack.length;
    expect(handlerCount(post)).toBe(handlerCount(del));
  });
});
