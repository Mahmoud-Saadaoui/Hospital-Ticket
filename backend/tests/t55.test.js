const request = require("supertest");
const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const ClinicConfig = require("../models/ClinicConfig");
const Doctor = require("../models/Doctor");
const PatientProfile = require("../models/PatientProfile");
const Specialty = require("../models/Specialty");
const { createApp } = require("../app");
const {
  extractBarcodeToken,
  generateBarcodeToken,
  publicTicketUrl,
  resolveBarcodeLookup,
} = require("../services/barcodeService");
const { resolveScannedAppointment } = require("../services/scanService");
const { printAppointment } = require("../services/printService");

const APPOINTMENT_DATE = new Date("2099-03-04T09:30:00.000Z");

const seed = async ({ status = "booked", anonymized = false } = {}) => {
  await ClinicConfig.create({
    singletonKey: "default",
    name: { fr: "Clinique Test", en: "Test Clinic", ar: "عيادة" },
    contact: { phone: "+216 71 000 000", email: "desk@clinic.test", address: "1 rue" },
  });
  const specialty = await Specialty.create({
    key: `spec-${new mongoose.Types.ObjectId()}`,
    name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
  });
  const doctor = await Doctor.create({
    specialtyId: specialty._id,
    fullName: "Dr Amal",
    specialty: "Heart",
    email: `doctor-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+21655000111",
  });
  const profile = await PatientProfile.create({
    firstName: "Sami",
    lastName: "Ben Ali",
    phone: "+21698765432",
    source: "walk_in",
    ...(anonymized ? { anonymizedAt: new Date() } : {}),
  });
  const token = generateBarcodeToken();
  const appointment = await Appointment.create({
    barcodeToken: token,
    doctorId: doctor._id,
    specialtyId: specialty._id,
    patientProfileId: profile._id,
    appointmentDateUtc: APPOINTMENT_DATE,
    status,
    source: "walk_in",
  });
  return { token, appointment, specialty };
};

const app = () => createApp({ checkDatabase: async () => true });

describe("T55 public ticket URL in the QR", () => {
  it("builds <APP_ORIGIN>/t/<token> and extracts the token back", () => {
    const previous = process.env.APP_ORIGIN;
    process.env.APP_ORIGIN = "https://rdv.clinic.test";
    try {
      expect(publicTicketUrl("AbC123_token-01x")).toBe("https://rdv.clinic.test/t/AbC123_token-01x");
    } finally {
      if (previous === undefined) delete process.env.APP_ORIGIN;
      else process.env.APP_ORIGIN = previous;
    }
    expect(extractBarcodeToken("https://rdv.clinic.test/t/AbC123_token-01x")).toBe("AbC123_token-01x");
    expect(extractBarcodeToken(" http://localhost:5173/t/AbC123_token-01x/ ")).toBe("AbC123_token-01x");
    expect(resolveBarcodeLookup("AbC123_token-01x")).toEqual({ barcodeToken: "AbC123_token-01x" });
    // Any other URL is kept as is and so matches no appointment.
    expect(extractBarcodeToken("https://evil.test/x/AbC123_token-01x")).toBe(
      "https://evil.test/x/AbC123_token-01x"
    );
  });

  it("resolves a scan from the bare token or the QR URL", async () => {
    const { token } = await seed();
    const actor = { roles: ["admin"] };
    const fromToken = await resolveScannedAppointment(token, { actor });
    const fromUrl = await resolveScannedAppointment(`http://localhost:5173/t/${token}`, { actor });
    expect(fromUrl.appointmentId).toEqual(fromToken.appointmentId);
  });

  it("puts the clinic name and phone on the printed ticket", async () => {
    const { appointment } = await seed();
    const payload = await printAppointment(appointment._id, {
      actor: { roles: ["admin"] },
      actorUserId: new mongoose.Types.ObjectId(),
    });
    expect(payload.clinic.phone).toBe("+216 71 000 000");
    expect(payload.clinic.name.en).toBe("Test Clinic");
    expect(payload.appointmentDate).toEqual(APPOINTMENT_DATE);
    expect(payload.barcodeToken).toBe(appointment.barcodeToken);
  });
});

describe("T55 GET /appointment/public/:token", () => {
  it("returns only the first name, doctor, date, status and clinic, without auth", async () => {
    const { token } = await seed();
    const res = await request(app()).get(`/appointment/public/${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.ticket).toEqual({
      status: "booked",
      appointmentDate: APPOINTMENT_DATE.toISOString(),
      patient: { firstName: "Sami" },
      doctor: { name: "Dr Amal" },
      clinic: {
        name: { fr: "Clinique Test", en: "Test Clinic", ar: "عيادة" },
        phone: "+216 71 000 000",
      },
    });
    const body = JSON.stringify(res.body);
    expect(body).not.toContain("Ben Ali");
    expect(body).not.toContain("98765432");
    expect(body).not.toContain("desk@clinic.test");
    expect(body).not.toContain("Cardiology");
    expect(body).not.toContain("data:image");
  });

  it.each([
    ["unknown", () => generateBarcodeToken()],
    ["malformed", () => "not a token!"],
    ["too short", () => "abc"],
  ])("returns 404 APPOINTMENT_NOT_FOUND for an %s token", async (_label, makeToken) => {
    await seed();
    const res = await request(app()).get(`/appointment/public/${encodeURIComponent(makeToken())}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      status: "fail",
      data: { title: "Appointment not found", code: "APPOINTMENT_NOT_FOUND" },
    });
  });

  it("returns the status only for a cancelled appointment", async () => {
    const { token } = await seed({ status: "cancelled" });
    const res = await request(app()).get(`/appointment/public/${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.ticket).toEqual({ status: "cancelled" });
  });

  it("returns the status only for an anonymized patient", async () => {
    const { token } = await seed({ status: "completed", anonymized: true });
    const res = await request(app()).get(`/appointment/public/${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.ticket).toEqual({ status: "completed" });
  });

  it("is rate limited", async () => {
    const server = app();
    let last;
    for (let i = 0; i < 61; i += 1) {
      last = await request(server).get("/appointment/public/abc");
    }
    expect(last.status).toBe(429);
    expect(last.body.data.code).toBe("RATE_LIMITED");
  });
});
