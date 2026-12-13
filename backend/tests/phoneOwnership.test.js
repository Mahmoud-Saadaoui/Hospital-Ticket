const request = require("supertest");
const Doctor = require("../models/Doctor");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const Specialty = require("../models/Specialty");
const ContactRegistry = require("../models/ContactRegistry");
const { createApp } = require("../app");
const { notificationService } = require("../services/notifications/notificationService");
const { createDoctor, updateDoctor } = require("../controller/doctorController");
const { updateOwnProfile } = require("../services/userService");
const { bookAppointment } = require("../services/bookingService");

// A doctor's phone is theirs alone; patients may still share one between them.
const DOCTOR_PHONE = "+21622123456";
const PERSON_PHONE = "+21655123456";

let ipCounter = 0;
const post = (path, body) =>
  request(createApp({ trustProxy: 1 }))
    .post(path)
    .set("X-Forwarded-For", `203.0.113.${++ipCounter}`)
    .send(body);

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

describe("a doctor's phone is reserved for that doctor", () => {
  let specialty;
  let doctor;
  let admin;

  beforeAll(async () => {
    process.env.ACCESS_TOKEN_SECRET ||= "phone-secret-".padEnd(40, "x");
    await ContactRegistry.createCollection();
    await ContactRegistry.syncIndexes();
  });

  beforeEach(async () => {
    vi.spyOn(notificationService, "sendEmailVerification").mockResolvedValue({ status: "sent" });
    specialty = await Specialty.create({ key: "gp", name: { fr: "Généraliste", en: "GP", ar: "عام" } });
    doctor = await Doctor.create({ fullName: "Dr Amal", specialtyId: specialty._id, phone: DOCTOR_PHONE });
    admin = await User.create({
      name: "Admin",
      username: "owner",
      password: "hashed",
      roles: ["admin"],
      emailVerified: true,
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it("refuses a patient sign-up with a doctor's number, in any written form", async () => {
    const res = await post("/auth/register", {
      name: "Typo Patient",
      email: "typo@example.com",
      phone: "22 123 456",
      password: "Correct-Horse-9",
      acceptPrivacy: true,
    });
    expect(res.status).toBe(409);
    expect(res.body.data.code).toBe("PHONE_IN_USE");
    expect(await User.exists({ email: "typo@example.com" })).toBeNull();
  });

  it("refuses a doctor's number on the caller's own profile", async () => {
    const patient = await User.create({ name: "P", email: "p@example.com", phone: PERSON_PHONE, roles: ["patient"] });
    await expect(updateOwnProfile(patient._id, { phone: DOCTOR_PHONE })).rejects.toMatchObject({
      code: "PHONE_IN_USE",
    });
    const updated = await updateOwnProfile(patient._id, { phone: "+21698765432" });
    expect(updated.phone).toBe("+21698765432");
  });

  it("refuses a doctor's number for a new walk-in patient", async () => {
    await expect(
      bookAppointment({
        actor: { userId: admin._id, roles: ["admin"], user: admin },
        doctorId: doctor._id,
        appointmentDate: new Date(Date.now() + 86400000).toISOString(),
        newPatient: { firstName: "Walk", phone: DOCTOR_PHONE },
        source: "walk_in",
      })
    ).rejects.toMatchObject({ status: 409, code: "PHONE_IN_USE" });
    expect(await PatientProfile.exists({ firstName: "Walk" })).toBeNull();
  });

  it("refuses a doctor whose number an account or a patient profile already uses", async () => {
    await User.create({ name: "P", email: "p2@example.com", phone: PERSON_PHONE, roles: ["patient"] });
    const created = await run(createDoctor, {
      userId: admin._id,
      body: { fullName: "Dr New", specialtyId: String(specialty._id), phone: PERSON_PHONE },
    });
    expect(created.statusCode).toBe(409);
    expect(created.body.data.code).toBe("PHONE_IN_USE");

    await PatientProfile.create({ firstName: "Walk", phone: "+21697000111", source: "walk_in" });
    const updated = await run(updateDoctor, {
      userId: admin._id,
      params: { id: String(doctor._id) },
      body: { phone: "+21697000111" },
    });
    expect(updated.statusCode).toBe(409);
    expect(updated.body.data.code).toBe("PHONE_IN_USE");
    expect((await Doctor.findById(doctor._id)).phone).toBe(DOCTOR_PHONE);
  });

  it("still lets two patients share a number and a doctor keep its own", async () => {
    await User.create({ name: "A", email: "a@example.com", phone: PERSON_PHONE, roles: ["patient"] });
    const res = await post("/auth/register", {
      name: "Family Member",
      email: "family@example.com",
      phone: PERSON_PHONE,
      password: "Correct-Horse-9",
      acceptPrivacy: true,
    });
    expect(res.status).toBe(200);

    const same = await run(updateDoctor, {
      userId: admin._id,
      params: { id: String(doctor._id) },
      body: { phone: DOCTOR_PHONE },
    });
    expect(same.statusCode).toBe(200);
  });
});
