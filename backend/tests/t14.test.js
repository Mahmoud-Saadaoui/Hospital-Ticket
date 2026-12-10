const express = require("express");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const appointmentRoutes = require("../routes/appointmentRoutes");
const errorHandler = require("../middleware/errorHandler");
const { bookAppointment } = require("../services/bookingService");
const { createNotificationService } = require("../services/notifications/notificationService");

// T33: booking needs a free slot, so the doctor works 08:00-16:00 every day.
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "08:00", end: "16:00" }));

const uid = () => new mongoose.Types.ObjectId().toString();
const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
// 2099-01-02 09:00 in Africa/Tunis.
const SLOT = new Date("2099-01-02T08:00:00.000Z");

const LEGACY_FIELDS = [
  "barcode",
  "legacyBarcode",
  "barcodeImage",
  "barcodeImages",
  "doctor",
  "patient",
  "appointmentDate",
  "confirmationState",
  "rescheduledTo",
];

// Binary-safe body parser for supertest so PNG responses arrive as a Buffer.
const binary = (res, callback) => {
  const chunks = [];
  res.on("data", (chunk) => chunks.push(chunk));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
};

describe("T14 single source of truth for Appointment fields", () => {
  it("the schema keeps only the PLAN §4.4 fields", () => {
    const paths = Object.keys(Appointment.schema.paths).filter(
      (path) => !["_id", "__v", "createdAt", "updatedAt"].includes(path)
    );
    for (const legacy of LEGACY_FIELDS) expect(paths).not.toContain(legacy);
    expect(paths.sort()).toEqual([
      "appointmentDateUtc",
      "barcodeToken",
      "bookedByUserId",
      "cancelReason",
      "cancelledAt",
      "cancelledBy",
      "checkedInAt",
      "checkedInBy",
      "clinicLocalDateKey",
      "completedAt",
      "completedBy",
      "doctorId",
      "durationMinutes",
      "followUpOf",
      "noShowAt",
      "noShowBy",
      "occupiesSlot",
      "patientProfileId",
      "reminderSentAt",
      "source",
      "specialtyId",
      "status",
    ]);
  });

  it("has exactly the barcodeToken, two partial unique, and workspace indexes", async () => {
    await Appointment.syncIndexes();
    const indexes = (await Appointment.collection.indexes()).filter(({ name }) => name !== "_id_");
    expect(indexes).toHaveLength(4);
    expect(indexes).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: { barcodeToken: 1 }, unique: true }),
      expect.objectContaining({
        key: { doctorId: 1, appointmentDateUtc: 1 },
        unique: true,
        partialFilterExpression: { occupiesSlot: true },
      }),
      expect.objectContaining({
        key: { patientProfileId: 1, doctorId: 1, clinicLocalDateKey: 1 },
        unique: true,
        partialFilterExpression: { occupiesSlot: true },
      }),
      expect.objectContaining({ key: { clinicLocalDateKey: 1, status: 1, specialtyId: 1 } }),
    ]));
  });

  it("derives clinicLocalDateKey from appointmentDateUtc; slot rules live in booking (T33)", async () => {
    const base = {
      barcodeToken: `T14-${uid()}`,
      doctorId: new mongoose.Types.ObjectId(),
      patientProfileId: new mongoose.Types.ObjectId(),
    };
    const appointment = await Appointment.create({ ...base, appointmentDateUtc: SLOT });
    expect(appointment.clinicLocalDateKey).toBe("2099-01-02");
    expect(appointment.durationMinutes).toBe(30);
  });
});

describe("T14 ticket images on demand", () => {
  let app;
  let cardio;
  let derma;
  let doctor;
  let owner;
  let stranger;
  let staff;
  let outOfScopeStaff;
  let admin;
  let appointment;

  const tokenFor = (user) =>
    jwt.sign({ userInfo: { id: user.id } }, process.env.ACCESS_TOKEN_SECRET);

  const getImage = (user, format = "qr", id = appointment._id) => {
    const req = request(app).get(`/appointment/${id}/ticket-image?format=${format}`);
    return (user ? req.set("Authorization", `Bearer ${tokenFor(user)}`) : req)
      .buffer(true)
      .parse(binary);
  };

  beforeAll(() => {
    process.env.ACCESS_TOKEN_SECRET = "t14-test-secret";
    app = express();
    app.use(express.json());
    app.use("/appointment", appointmentRoutes);
    app.use(errorHandler);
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
    doctor = await Doctor.create({
      fullName: "Dr Heart",
      weeklySchedule: ALL_WEEK,
      specialtyId: cardio._id,
      email: `heart-${uid()}@example.com`,
      phone: "+21655000111",
    });
    const make = (name, roles, extra = {}) =>
      User.create({ name, email: `${name}-${uid()}@example.com`, password: "x", roles, ...extra });
    owner = await make("owner", ["patient"]);
    stranger = await make("stranger", ["patient"]);
    staff = await make("staff", ["staff"], { specialtyIds: [cardio._id] });
    outOfScopeStaff = await make("derma", ["staff"], { specialtyIds: [derma._id] });
    admin = await make("admin", ["admin"]);
    const profile = await PatientProfile.create({ firstName: "Karim", userId: owner._id });
    appointment = await Appointment.create({
      barcodeToken: "T14ImageToken123",
      doctorId: doctor._id,
      specialtyId: cardio._id,
      patientProfileId: profile._id,
      appointmentDateUtc: SLOT,
    });
  });

  it.each([
    ["owner", () => owner, "qr"],
    ["staff in scope", () => staff, "code128"],
    ["admin", () => admin, "qr"],
  ])("returns a privately cacheable PNG to the %s", async (_label, user, format) => {
    const res = await getImage(user(), format);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.headers["cache-control"]).toMatch(/^private\b/);
    expect(res.headers["cache-control"]).not.toMatch(/public/);
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.subarray(0, 8)).toEqual(PNG_MAGIC);
  });

  it("refuses another patient with FORBIDDEN", async () => {
    const res = await getImage(stranger);
    expect(res.status).toBe(403);
    expect(JSON.parse(res.body.toString()).data.code).toBe("FORBIDDEN");
  });

  it("refuses staff outside the specialty with WRONG_DEPARTMENT", async () => {
    const res = await getImage(outOfScopeStaff);
    expect(res.status).toBe(403);
    expect(JSON.parse(res.body.toString()).data.code).toBe("WRONG_DEPARTMENT");
  });

  it("validates the format, the id, and authentication", async () => {
    const badFormat = await getImage(admin, "png");
    expect(badFormat.status).toBe(400);
    expect(JSON.parse(badFormat.body.toString()).data.code).toBe("VALIDATION_ERROR");

    const missing = await getImage(admin, "qr", new mongoose.Types.ObjectId());
    expect(missing.status).toBe(404);
    expect(JSON.parse(missing.body.toString()).data.code).toBe("APPOINTMENT_NOT_FOUND");

    const anonymous = await getImage(null);
    expect(anonymous.status).toBe(401);
  });

  it("booking stores only the token, never images or legacy fields", async () => {
    const sent = [];
    const booked = await bookAppointment({
      actor: { userId: admin._id, roles: admin.roles, user: admin },
      doctorId: String(doctor._id),
      appointmentDate: new Date("2099-01-03T08:00:00.000Z").toISOString(),
      patientProfileId: String(appointment.patientProfileId),
      notificationService: { sendAppointmentConfirmation: async (payload) => sent.push(payload) },
    });
    const raw = await Appointment.collection.findOne({ _id: booked._id });
    for (const legacy of LEGACY_FIELDS) expect(raw).not.toHaveProperty(legacy);
    expect(raw.barcodeToken).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(sent[0]).toMatchObject({ barcodeText: raw.barcodeToken });
    expect(sent[0]).not.toHaveProperty("barcodeImages");
  });
});

describe("T14 ticket email embeds images generated at send time", () => {
  it("attaches the QR and Code 128 as inline PNGs referenced from the HTML", async () => {
    const messages = [];
    const service = createNotificationService({
      DeliveryModel: {
        create: async (payload) => ({ _id: "delivery-t14", ...payload }),
        updateOne: async () => {},
      },
      emailAdapter: {
        send: async (message) => {
          messages.push(message);
          return { providerMessageId: "m-1" };
        },
      },
    });
    const result = await service.sendAppointmentConfirmation({
      to: "patient@example.com",
      appointmentId: "appointment-t14",
      barcodeText: "T14MailToken1234",
      appointmentDate: SLOT,
      locale: "fr",
    });

    expect(result.status).toBe("sent");
    const [message] = messages;
    expect(message.html).toContain('src="cid:ticket-qr"');
    expect(message.html).toContain('src="cid:ticket-code128"');
    expect(message.html).not.toContain("data:image");
    expect(message.attachments.map(({ cid }) => cid).sort()).toEqual([
      "ticket-code128",
      "ticket-qr",
    ]);
    for (const attachment of message.attachments) {
      expect(attachment.contentType).toBe("image/png");
      expect(attachment.content.subarray(0, 8)).toEqual(PNG_MAGIC);
    }
  });
});
