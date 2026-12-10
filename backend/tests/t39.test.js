const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const NotificationDelivery = require("../models/NotificationDelivery");
const { sendDueReminders } = require("../jobs/reminderJob");
const { startJobs, REMINDER_SCHEDULE } = require("../jobs");
const { createNotificationService } = require("../services/notifications/notificationService");
const { renderAppointmentReminder } = require("../services/notifications/emailTemplates");

const uid = () => new mongoose.Types.ObjectId().toString();
const HOUR = 60 * 60 * 1000;
// 2099-01-01 09:00 Africa/Tunis (UTC+1).
const NOW = new Date("2099-01-01T08:00:00.000Z");
const inHours = (h) => new Date(NOW.getTime() + h * HOUR);

describe("T39 day-before reminder job", () => {
  let doctor;
  let owner;

  const makeNotifications = (send = async () => ({ messageId: "msg-1" })) => {
    const sent = [];
    const service = createNotificationService({
      emailAdapter: {
        async send(message) {
          sent.push(message);
          const result = await send(message);
          return { providerMessageId: result.messageId };
        },
      },
    });
    return { service, sent };
  };

  // A fresh profile per appointment avoids the one-per-doctor-per-day index.
  // One account per appointment: a user has a single profile. `owner` is the last one.
  const createAppointment = async (appointmentDateUtc, overrides = {}, profileFields = {}) => {
    owner = await User.create({
      name: "owner",
      email: `owner-${uid()}@example.com`,
      password: "x",
      roles: ["patient"],
    });
    const profile = await PatientProfile.create({
      firstName: "Rem",
      lastName: "Inder",
      userId: owner._id,
      ...profileFields,
    });
    return Appointment.create({
      barcodeToken: `T39-${uid()}`,
      doctorId: doctor._id,
      patientProfileId: profile._id,
      appointmentDateUtc,
      ...overrides,
    });
  };

  beforeEach(async () => {
    await ClinicConfig.create({ remindersEnabled: true, defaultLanguage: "ar" });
    const specialty = await Specialty.create({
      key: `gp-${uid()}`,
      name: { fr: "Généraliste", en: "General", ar: "طب عام" },
    });
    doctor = await Doctor.create({
      fullName: "Dr Remind",
      specialtyId: specialty._id,
      email: `d-${uid()}@example.com`,
      phone: `+2165${Math.floor(Math.random() * 1e7)}`,
    });
  });

  it("defaults reminderSentAt to null", async () => {
    const appointment = await createAppointment(inHours(24));
    expect(appointment.reminderSentAt).toBeNull();
  });

  it("sends only to booked appointments 20–28 h ahead, in the clinic language, and sets reminderSentAt", async () => {
    const { service, sent } = makeNotifications();
    const due = await createAppointment(inHours(24));
    const dueEmail = owner.email;
    const tooSoon = await createAppointment(inHours(19.5));
    const tooLate = await createAppointment(inHours(28.5));
    const cancelled = await createAppointment(inHours(22), { status: "cancelled" });
    const alreadySent = await createAppointment(inHours(26), { reminderSentAt: inHours(-1) });

    const result = await sendDueReminders({ now: NOW, notifications: service });
    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0, skipped: false });

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(dueEmail);
    expect(sent[0].subject).toBe("تذكير: موعدك غداً");
    expect(sent[0].text).toContain("Dr Remind");
    expect(sent[0].text).toContain(due.barcodeToken);
    expect(sent[0].html).toContain('dir="rtl"');

    expect((await Appointment.findById(due._id)).reminderSentAt).toEqual(NOW);
    for (const other of [tooSoon, tooLate, cancelled]) {
      expect((await Appointment.findById(other._id)).reminderSentAt).toBeNull();
    }
    expect((await Appointment.findById(alreadySent._id)).reminderSentAt).toEqual(inHours(-1));

    const delivery = await NotificationDelivery.findOne({ appointmentId: due._id }).lean();
    expect(delivery).toMatchObject({
      type: "appointment_reminder",
      status: "sent",
      locale: "ar",
    });
  });

  it("is idempotent, including concurrent runs", async () => {
    const { service, sent } = makeNotifications();
    await createAppointment(inHours(21));
    await createAppointment(inHours(27));

    const [a, b] = await Promise.all([
      sendDueReminders({ now: NOW, notifications: service }),
      sendDueReminders({ now: NOW, notifications: service }),
    ]);
    expect(a.claimed + b.claimed).toBe(2);
    expect(sent).toHaveLength(2);

    await expect(sendDueReminders({ now: NOW, notifications: service })).resolves.toMatchObject({
      claimed: 0,
    });
    expect(sent).toHaveLength(2);
    expect(await NotificationDelivery.countDocuments({ type: "appointment_reminder" })).toBe(2);
  });

  it("does nothing when reminders are disabled", async () => {
    await ClinicConfig.updateOne({}, { $set: { remindersEnabled: false } });
    const { service, sent } = makeNotifications();
    const appointment = await createAppointment(inHours(24));

    await expect(sendDueReminders({ now: NOW, notifications: service })).resolves.toMatchObject({
      skipped: true,
      claimed: 0,
    });
    expect(sent).toHaveLength(0);
    expect((await Appointment.findById(appointment._id)).reminderSentAt).toBeNull();
  });

  it("records a failed send without resending it on the next run", async () => {
    const { service, sent } = makeNotifications(async () => {
      throw new Error("smtp down");
    });
    const appointment = await createAppointment(inHours(24));

    await expect(sendDueReminders({ now: NOW, notifications: service })).resolves.toMatchObject({
      claimed: 1,
      failed: 1,
    });
    await sendDueReminders({ now: NOW, notifications: service });
    expect(sent).toHaveLength(1);

    const delivery = await NotificationDelivery.findOne({ appointmentId: appointment._id }).lean();
    expect(delivery).toMatchObject({ status: "failed", lastErrorCode: "EMAIL_DELIVERY_FAILED" });
  });

  it("emails a walk-in profile address and skips a profile without email", async () => {
    const { service, sent } = makeNotifications();
    const walkInEmail = `walkin-${uid()}@example.com`;
    await createAppointment(inHours(24), {}, { userId: undefined, email: walkInEmail });
    const noEmail = await createAppointment(inHours(25), {}, { userId: undefined });

    const result = await sendDueReminders({ now: NOW, notifications: service });
    expect(result).toMatchObject({ claimed: 2, sent: 1 });
    expect(sent.map((m) => m.to)).toEqual([walkInEmail]);
    // Claimed anyway, so the job does not retry it every hour.
    expect((await Appointment.findById(noEmail._id)).reminderSentAt).toEqual(NOW);
  });

  it("renders fr and en reminders", () => {
    const fr = renderAppointmentReminder({
      locale: "fr",
      doctorName: "Dr X",
      appointmentDate: inHours(24),
      barcodeText: "ABC",
      timeZone: "Africa/Tunis",
    });
    expect(fr.subject).toBe("Rappel : votre rendez-vous de demain");
    expect(fr.html).toContain('dir="ltr"');
    const en = renderAppointmentReminder({
      locale: "en",
      appointmentDate: inHours(24),
      timeZone: "Africa/Tunis",
    });
    expect(en.subject).toBe("Reminder: your appointment tomorrow");
    expect(en.text).not.toContain("Doctor:");
  });

  it("is scheduled hourly in the clinic timezone", () => {
    const cron = { schedule: vi.fn(() => ({ stop: vi.fn() })) };
    expect(startJobs({ env: { RUN_JOBS: "true" }, cron, timezone: "Africa/Tunis" })).toHaveLength(4);
    expect(REMINDER_SCHEDULE).toBe("0 * * * *");
    expect(cron.schedule).toHaveBeenCalledWith(REMINDER_SCHEDULE, expect.any(Function), {
      timezone: "Africa/Tunis",
    });
  });
});
