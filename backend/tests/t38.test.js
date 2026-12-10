const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const NotificationDelivery = require("../models/NotificationDelivery");
const { cancelAppointment } = require("../services/appointmentService");
const { createNotificationService } = require("../services/notifications/notificationService");
const { renderAppointmentCancellation } = require("../services/notifications/emailTemplates");

// Africa/Tunis is UTC+1: 2099-01-02 08:00 local is 07:00Z.
const START = new Date("2099-01-02T07:00:00.000Z");
const uid = () => new mongoose.Types.ObjectId().toString();

describe("T38 cancellation emails", () => {
  let specialty;
  let doctor;
  let staff;
  let admin;
  let owner;
  let ownerProfile;
  let walkInProfile;

  const actorOf = (user) => ({ userId: user._id, roles: user.roles, user });

  const createAppointment = (overrides = {}) =>
    Appointment.create({
      barcodeToken: `T38-${uid()}`,
      doctorId: doctor._id,
      specialtyId: specialty._id,
      patientProfileId: ownerProfile._id,
      appointmentDateUtc: START,
      ...overrides,
    });

  // A real notification service with a fake transport, so delivery rows are real.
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

  beforeEach(async () => {
    await ClinicConfig.create({ specialtyMode: "multi", defaultLanguage: "ar" });
    specialty = await Specialty.create({
      key: `cardio-${uid()}`,
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });
    doctor = await Doctor.create({
      fullName: "Dr Cancel",
      specialtyId: specialty._id,
      email: `d-${uid()}@example.com`,
      phone: `+2165${Math.floor(Math.random() * 1e7)}`,
    });
    const make = (name, roles, extra = {}) =>
      User.create({ name, email: `${name}-${uid()}@example.com`, password: "x", roles, ...extra });
    staff = await make("staff", ["staff"], { specialtyIds: [specialty._id] });
    admin = await make("admin", ["admin"]);
    owner = await make("owner", ["patient"]);
    ownerProfile = await PatientProfile.create({
      firstName: "Linked",
      lastName: "Owner",
      userId: owner._id,
    });
    walkInProfile = await PatientProfile.create({
      firstName: "Walk",
      lastName: "In",
      email: `walkin-${uid()}@example.com`,
    });
  });

  it("staff cancel emails the account address in the clinic language with the clinic reason", async () => {
    const { service, sent } = makeNotifications();
    const appointment = await createAppointment();
    await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(staff),
      reason: "private note",
      locale: "en",
      notifications: service,
    });

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(owner.email);
    expect(sent[0].subject).toBe("تم إلغاء موعدك");
    expect(sent[0].text).toContain("قامت العيادة بإلغاء موعدك");
    expect(sent[0].text).toContain("Dr Cancel");
    expect(sent[0].text).not.toContain("private note");

    const delivery = await NotificationDelivery.findOne({ appointmentId: appointment._id }).lean();
    expect(delivery).toMatchObject({
      type: "appointment_cancelled",
      templateKey: "appointment_cancelled",
      status: "sent",
      locale: "ar",
      providerMessageId: "msg-1",
    });
    expect(String(delivery.recipientUserId)).toBe(String(owner._id));
  });

  it("admin cancel of a walk-in uses the profile email", async () => {
    const { service, sent } = makeNotifications();
    const appointment = await createAppointment({ patientProfileId: walkInProfile._id });
    await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(admin),
      notifications: service,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(walkInProfile.email);
    const delivery = await NotificationDelivery.findOne({ appointmentId: appointment._id }).lean();
    expect(delivery.recipientUserId ?? null).toBeNull();
  });

  it("a schedule-conflict cancel says so", async () => {
    const { service, sent } = makeNotifications();
    const appointment = await createAppointment();
    await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(admin),
      category: "schedule_conflict",
      notifications: service,
    });
    expect(sent[0].text).toContain("الطبيب أو العيادة غير متاح");
  });

  it("a patient's own cancel sends a confirmation in the request language", async () => {
    const { service, sent } = makeNotifications();
    const appointment = await createAppointment();
    await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(owner),
      locale: "fr",
      category: "schedule_conflict",
      notifications: service,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("Confirmation d'annulation");
    expect(sent[0].text).toContain("à votre demande");
  });

  it("a send failure keeps the cancellation and records a failed delivery", async () => {
    const { service } = makeNotifications(async () => {
      throw new Error("SMTP down");
    });
    const appointment = await createAppointment();
    const result = await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(staff),
      notifications: service,
    });
    expect(result.status).toBe("cancelled");
    const stored = await Appointment.findById(appointment._id).lean();
    expect(stored.status).toBe("cancelled");
    const delivery = await NotificationDelivery.findOne({ appointmentId: appointment._id }).lean();
    expect(delivery).toMatchObject({ status: "failed", lastErrorCode: "EMAIL_DELIVERY_FAILED" });
  });

  it("a notification service that throws never undoes the cancellation", async () => {
    const appointment = await createAppointment();
    const result = await cancelAppointment({
      appointmentId: appointment._id,
      actor: actorOf(admin),
      notifications: {
        sendAppointmentCancellation: async () => {
          throw new Error("boom");
        },
      },
    });
    expect(result.status).toBe("cancelled");
  });

  it("no email when the patient has no address, and none when the cancel is refused", async () => {
    const { service, sent } = makeNotifications();
    const noEmail = await PatientProfile.create({ firstName: "No", lastName: "Mail" });
    const appointment = await createAppointment({ patientProfileId: noEmail._id });
    await cancelAppointment({ appointmentId: appointment._id, actor: actorOf(admin), notifications: service });
    expect(sent).toHaveLength(0);

    const other = await createAppointment();
    await cancelAppointment({ appointmentId: other._id, actor: actorOf(admin), notifications: service });
    await expect(
      cancelAppointment({ appointmentId: other._id, actor: actorOf(admin), notifications: service })
    ).rejects.toMatchObject({ code: "INVALID_STATUS_TRANSITION" });
    expect(sent).toHaveLength(1);
  });

  it("rejects an unknown category", async () => {
    const appointment = await createAppointment();
    await expect(
      cancelAppointment({ appointmentId: appointment._id, actor: actorOf(admin), category: "bogus" })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("renders every locale and category, RTL for Arabic, and escapes the doctor name", () => {
    for (const locale of ["fr", "en", "ar"]) {
      for (const category of ["patient_request", "clinic", "schedule_conflict"]) {
        const email = renderAppointmentCancellation({
          locale,
          category,
          doctorName: "<b>Dr</b>",
          appointmentDate: START,
          timeZone: "Africa/Tunis",
        });
        expect(email.subject).toBeTruthy();
        expect(email.html).toContain(`dir="${locale === "ar" ? "rtl" : "ltr"}"`);
        expect(email.html).toContain("&lt;b&gt;Dr&lt;/b&gt;");
      }
    }
  });
});
