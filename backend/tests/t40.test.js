const request = require("supertest");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const NotificationDelivery = require("../models/NotificationDelivery");
const { createApp } = require("../app");
const {
  createNotificationService,
  notificationService,
} = require("../services/notifications/notificationService");
const { retryDueDeliveries, purgeOldDeliveries } = require("../jobs/emailRetryJob");
const { startJobs, EMAIL_RETRY_SCHEDULE } = require("../jobs");

const SECRET = "x".repeat(40);
const MIN = 60 * 1000;
const uid = () => new mongoose.Types.ObjectId().toString();
const T0 = new Date("2099-01-01T08:00:00.000Z");
const at = (minutes) => new Date(T0.getTime() + minutes * MIN);

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

const as = (user) => {
  const app = createApp();
  const token = jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);
  const auth = (req) => req.set("Authorization", `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
  };
};

// An email adapter whose outcome the test controls, with a movable clock.
const makeService = () => {
  const state = { fail: true, now: T0, sent: [] };
  const service = createNotificationService({
    emailAdapter: {
      async send(message) {
        if (state.fail) throw new Error("smtp down");
        state.sent.push(message);
        return { providerMessageId: `m-${state.sent.length}` };
      },
    },
    clock: () => state.now,
  });
  return { service, state };
};

describe("T40 delivery retry and failure view", () => {
  let doctor;
  let appointment;

  beforeEach(async () => {
    await ClinicConfig.create({ defaultLanguage: "fr" });
    const specialty = await Specialty.create({
      key: `gp-${uid()}`,
      name: { fr: "Généraliste", en: "General", ar: "طب عام" },
    });
    doctor = await Doctor.create({
      fullName: "Dr Retry",
      specialtyId: specialty._id,
      email: `d-${uid()}@example.com`,
      phone: `+2165${Math.floor(Math.random() * 1e7)}`,
    });
    const profile = await PatientProfile.create({ firstName: "Re", lastName: "Try" });
    appointment = await Appointment.create({
      barcodeToken: `T40-${uid()}`,
      doctorId: doctor._id,
      patientProfileId: profile._id,
      appointmentDateUtc: at(3 * 24 * 60),
    });
  });

  const sendReminder = (service) =>
    service.sendAppointmentReminder({
      to: "patient@example.com",
      appointmentId: appointment._id,
      doctorName: "Dr Retry",
      appointmentDate: appointment.appointmentDateUtc,
      barcodeText: appointment.barcodeToken,
    });

  it("retries a failed send 3 times with 5 min, 30 min, 2 h backoff, then gives up", async () => {
    const { service, state } = makeService();
    const first = await sendReminder(service);
    expect(first.status).toBe("failed");

    let delivery = await NotificationDelivery.findById(first.deliveryId).lean();
    expect(delivery).toMatchObject({ status: "failed", attempts: 1 });
    expect(delivery.nextAttemptAt).toEqual(at(5));

    // Not due yet: nothing is claimed.
    expect(await retryDueDeliveries({ now: at(4), notifications: service })).toMatchObject({
      claimed: 0,
    });

    for (const [minute, attempts, next] of [
      [5, 2, at(5 + 30)],
      [35, 3, at(35 + 120)],
    ]) {
      state.now = at(minute);
      expect(await retryDueDeliveries({ now: at(minute), notifications: service })).toMatchObject({
        claimed: 1,
        failed: 1,
      });
      delivery = await NotificationDelivery.findById(first.deliveryId).lean();
      expect(delivery).toMatchObject({ status: "failed", attempts });
      expect(delivery.nextAttemptAt).toEqual(next);
    }

    state.now = at(155);
    await retryDueDeliveries({ now: at(155), notifications: service });
    delivery = await NotificationDelivery.findById(first.deliveryId).lean();
    expect(delivery).toMatchObject({ status: "failed", attempts: 4, nextAttemptAt: null });

    // A final failure is never picked up again.
    expect(await retryDueDeliveries({ now: at(10_000), notifications: service })).toMatchObject({
      claimed: 0,
    });
  });

  it("a retry that succeeds marks the same row sent with the same content", async () => {
    const { service, state } = makeService();
    const first = await sendReminder(service);
    state.fail = false;
    state.now = at(5);
    expect(await retryDueDeliveries({ now: at(5), notifications: service })).toMatchObject({
      claimed: 1,
      sent: 1,
    });
    expect(state.sent).toHaveLength(1);
    expect(state.sent[0].to).toBe("patient@example.com");
    expect(state.sent[0].text).toContain("Dr Retry");
    expect(state.sent[0].text).toContain(appointment.barcodeToken);
    const delivery = await NotificationDelivery.findById(first.deliveryId).lean();
    expect(delivery).toMatchObject({ status: "sent", attempts: 2, nextAttemptAt: null });
    expect(await NotificationDelivery.countDocuments()).toBe(1);
  });

  it("retries a cancellation in its original category and attaches tickets to a confirmation", async () => {
    const { service, state } = makeService();
    await service.sendAppointmentCancellation({
      to: "patient@example.com",
      appointmentId: appointment._id,
      category: "clinic",
      doctorName: "Dr Retry",
      appointmentDate: appointment.appointmentDateUtc,
    });
    await service.sendAppointmentConfirmation({
      to: "patient@example.com",
      appointmentId: appointment._id,
      barcodeText: appointment.barcodeToken,
      appointmentDate: appointment.appointmentDateUtc,
    });
    const cancellation = await NotificationDelivery.findOne({ type: "appointment_cancelled" });
    expect(cancellation.context.category).toBe("clinic");

    state.fail = false;
    state.now = at(5);
    expect(await retryDueDeliveries({ now: at(5), notifications: service })).toMatchObject({
      claimed: 2,
      sent: 2,
    });
    const confirmation = state.sent.find((message) => message.attachments);
    expect(confirmation.attachments.length).toBeGreaterThan(0);
  });

  it("does not retry verification or reset emails (their token is never stored)", async () => {
    const { service } = makeService();
    const result = await service.sendEmailVerification({
      to: "patient@example.com",
      link: "https://clinic.test/verify-email?token=raw-secret",
    });
    const delivery = await NotificationDelivery.findById(result.deliveryId).lean();
    expect(delivery).toMatchObject({ status: "failed", attempts: 1, nextAttemptAt: null });
    expect(JSON.stringify(delivery)).not.toContain("raw-secret");
  });

  it("skips a reminder retry once the appointment is no longer booked", async () => {
    const { service, state } = makeService();
    const first = await sendReminder(service);
    await Appointment.updateOne({ _id: appointment._id }, { status: "cancelled" });
    state.fail = false;
    state.now = at(5);
    expect(await retryDueDeliveries({ now: at(5), notifications: service })).toMatchObject({
      claimed: 1,
      skipped: 1,
    });
    expect(state.sent).toHaveLength(0);
    expect((await NotificationDelivery.findById(first.deliveryId)).status).toBe("skipped");
  });

  it("purges delivery records older than 12 months", async () => {
    const base = {
      type: "appointment_reminder",
      channel: "email",
      recipientEmail: "p@example.com",
      templateKey: "appointment_reminder",
      status: "sent",
    };
    const old = await NotificationDelivery.create(base);
    const recent = await NotificationDelivery.create(base);
    await NotificationDelivery.collection.updateOne(
      { _id: old._id },
      { $set: { createdAt: new Date("2097-12-31T00:00:00.000Z") } }
    );
    await NotificationDelivery.collection.updateOne(
      { _id: recent._id },
      { $set: { createdAt: new Date("2098-02-01T00:00:00.000Z") } }
    );
    expect(await purgeOldDeliveries({ now: T0 })).toEqual({ deleted: 1 });
    expect(await NotificationDelivery.exists({ _id: old._id })).toBeNull();
    expect(await NotificationDelivery.exists({ _id: recent._id })).not.toBeNull();
  });

  it("schedules the retry and purge jobs", () => {
    const cron = { schedule: vi.fn(() => ({})) };
    expect(startJobs({ env: { RUN_JOBS: "true" }, cron, timezone: "Africa/Tunis" })).toHaveLength(4);
    expect(cron.schedule).toHaveBeenCalledWith(EMAIL_RETRY_SCHEDULE, expect.any(Function), {
      timezone: "Africa/Tunis",
    });
  });

  describe("admin failure view", () => {
    let admin;
    let staff;
    let finalFailure;

    beforeEach(async () => {
      admin = await User.create({ name: "Admin", username: `a-${uid()}`, password: "x", roles: ["admin"] });
      staff = await User.create({ name: "Staff", username: `s-${uid()}`, password: "x", roles: ["staff"] });
      const base = {
        channel: "email",
        recipientEmail: "jane.doe@example.com",
        status: "failed",
        lastErrorCode: "EMAIL_DELIVERY_FAILED",
      };
      finalFailure = await NotificationDelivery.create({
        ...base,
        type: "appointment_reminder",
        templateKey: "appointment_reminder",
        appointmentId: appointment._id,
        attempts: 4,
      });
      // Still retrying: not shown yet.
      await NotificationDelivery.create({
        ...base,
        type: "appointment_reminder",
        templateKey: "appointment_reminder",
        appointmentId: appointment._id,
        attempts: 1,
        nextAttemptAt: at(5),
      });
      // Final but not resendable (no appointment, token email).
      await NotificationDelivery.create({
        ...base,
        type: "password_reset",
        templateKey: "password_reset",
        attempts: 1,
      });
      await NotificationDelivery.create({ ...base, type: "appointment_reminder", templateKey: "x", status: "sent" });
    });

    afterEach(() => vi.restoreAllMocks());

    it("lists final failures with an appointment link and a masked recipient", async () => {
      const res = await as(admin).get("/users/notifications/failed");
      expect(res.status).toBe(200);
      const { items, pagination } = res.body.data;
      expect(pagination.total).toBe(2);
      const reminder = items.find((item) => String(item._id) === String(finalFailure._id));
      expect(reminder).toMatchObject({
        type: "appointment_reminder",
        attempts: 4,
        recipient: "j***@example.com",
        resendable: true,
        appointment: { barcodeToken: appointment.barcodeToken, status: "booked" },
      });
      const reset = items.find((item) => item.type === "password_reset");
      expect(reset).toMatchObject({ resendable: false, appointment: null });
      expect(JSON.stringify(res.body)).not.toContain("jane.doe@example.com");
    });

    it("is admin only", async () => {
      expect((await as(staff).get("/users/notifications/failed")).status).toBe(403);
      expect(
        (await as(staff).post(`/users/notifications/${finalFailure._id}/resend`)).status
      ).toBe(403);
    });

    it("resends a final failure once", async () => {
      const sent = [];
      vi.spyOn(notificationService, "retryDelivery").mockImplementation(async (delivery, options) => {
        sent.push({ attempts: delivery.attempts, options });
        await NotificationDelivery.updateOne({ _id: delivery._id }, { status: "sent" });
        return { status: "sent", deliveryId: delivery._id };
      });
      const res = await as(admin).post(`/users/notifications/${finalFailure._id}/resend`);
      expect(res.status).toBe(200);
      expect(sent).toEqual([{ attempts: 5, options: { autoRetry: false } }]);

      // Already sent: a second click is refused.
      const again = await as(admin).post(`/users/notifications/${finalFailure._id}/resend`);
      expect(again.status).toBe(409);
      expect(again.body.data.code).toBe("NOTIFICATION_NOT_RESENDABLE");
    });

    it("reports a resend that fails again, and refuses unknown or token emails", async () => {
      vi.spyOn(notificationService, "retryDelivery").mockResolvedValue({ status: "failed" });
      const res = await as(admin).post(`/users/notifications/${finalFailure._id}/resend`);
      expect(res.status).toBe(502);
      expect(res.body.data.code).toBe("EMAIL_SEND_FAILED");

      const reset = await NotificationDelivery.findOne({ type: "password_reset" });
      const refused = await as(admin).post(`/users/notifications/${reset._id}/resend`);
      expect(refused.status).toBe(409);
      expect(refused.body.data.code).toBe("NOTIFICATION_NOT_RESENDABLE");

      const missing = await as(admin).post(`/users/notifications/${uid()}/resend`);
      expect(missing.status).toBe(404);
      expect(missing.body.data.code).toBe("NOTIFICATION_NOT_FOUND");
    });
  });
});
