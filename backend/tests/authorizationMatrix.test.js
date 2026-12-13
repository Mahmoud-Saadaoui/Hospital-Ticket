// T54: authorization matrix (PLAN §4.6). Every route is called as each role and
// the outcome is checked: "allow" means the request passed authentication and
// authorization (any other result, such as 400, 404 or 409, is fine); "deny"
// means 401 UNAUTHORIZED for anonymous callers and a 403 authorization code for
// signed-in callers. A coverage test fails when a route is added without a row.
const fs = require("node:fs");
const path = require("node:path");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const Appointment = require("../models/Appointment");
const PatientProfile = require("../models/PatientProfile");
const ClinicConfig = require("../models/ClinicConfig");
const { createApp } = require("../app");

const SECRET = "x".repeat(40);
const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);
const oid = () => String(new mongoose.Types.ObjectId());
const FUTURE = "2099-01-05T07:00:00.000Z";

const ROLES = ["anonymous", "patient", "otherPatient", "outStaff", "inStaff", "admin"];
const AUTHZ_CODES = new Set([
  "FORBIDDEN",
  "WRONG_DEPARTMENT",
  "SPECIALTY_OUT_OF_SCOPE",
  "SCOPE_REQUIRED",
  "DOCTOR_OUT_OF_SCOPE",
  "CANNOT_CANCEL_APPOINTMENT",
  "PASSWORD_MANAGED_BY_ADMIN",
]);

// Columns follow ROLES: A = allow, D = deny.
const rule = (pattern) =>
  Object.fromEntries(ROLES.map((role, i) => [role, pattern[i] === "A"]));
const PUBLIC = rule("AAAAAA");
const SIGNED_IN = rule("DAAAAA");
const ADMIN = rule("DDDDDA");
const STAFF = rule("DDDAAA"); // any staff; the result itself is scoped
const STAFF_SCOPED = rule("DDDDAA"); // staff only for the target's specialty
const PATIENT = rule("DAADDD");
const OWNER_OR_STAFF_SCOPED = rule("DADDAA");
const NOT_STAFF = rule("DAADDA"); // change own password (T19)
const BOOK = rule("DAADAA");

// [method, path template, expectation, body?]. ":appt" is an appointment in the
// in-scope specialty owned by `patient`; ":doctor" is a doctor in that specialty.
const MATRIX = [
  // /auth (public; cookie routes are listed in EXCLUDED)
  ["post", "/auth/register", PUBLIC],
  ["post", "/auth/login", PUBLIC],
  ["post", "/auth/email/verify", PUBLIC],
  ["post", "/auth/email/resend", PUBLIC],
  ["post", "/auth/password/forgot", PUBLIC],
  ["post", "/auth/password/reset", PUBLIC],
  ["post", "/auth/google", PUBLIC],
  ["post", "/auth/invite/accept", PUBLIC],
  ["get", "/auth/csrf", PUBLIC],
  ["post", "/auth/password/change", NOT_STAFF],

  // /clinic
  ["get", "/clinic/public", PUBLIC],
  ["get", "/clinic/settings", ADMIN],
  ["patch", "/clinic/settings", ADMIN],
  ["post", "/clinic/logo", ADMIN],
  ["get", "/clinic/hours", ADMIN],
  ["put", "/clinic/hours", ADMIN],
  ["get", "/clinic/closures", ADMIN],
  ["post", "/clinic/closures", ADMIN],
  ["delete", "/clinic/closures/:any", ADMIN],

  // /specialties
  ["get", "/specialties", PUBLIC],
  ["post", "/specialties", ADMIN],
  ["patch", "/specialties/:otherSpecialty", ADMIN],
  ["delete", "/specialties/:otherSpecialty", ADMIN],

  // /doctor
  ["get", "/doctor", PUBLIC],
  ["get", "/doctor/:doctor", PUBLIC],
  ["get", "/doctor/:doctor/availability", PUBLIC],
  ["post", "/doctor/new", ADMIN],
  ["get", "/doctor/doctors", ADMIN],
  ["get", "/doctor/doctors/:doctor", ADMIN],
  ["get", "/doctor/doctors/:doctor/patients", STAFF_SCOPED],
  ["put", "/doctor/doctors/:doctor", ADMIN],
  ["post", "/doctor/doctors/:doctor/suspend", ADMIN],
  ["post", "/doctor/doctors/:doctor/reactivate", ADMIN],
  ["delete", "/doctor/doctors/:otherDoctor", ADMIN],
  ["post", "/doctor/upload-doctor-image/:doctor", ADMIN],
  ["get", "/doctor/:doctor/schedule", ADMIN],
  ["put", "/doctor/:doctor/schedule", ADMIN],
  ["get", "/doctor/:doctor/absences", ADMIN],
  ["post", "/doctor/:doctor/absences", ADMIN],
  ["delete", "/doctor/:doctor/absences/:any", ADMIN],

  // /appointment
  ["post", "/appointment/new", BOOK, (f) => ({ doctorId: f.doctor, appointmentDate: FUTURE })],
  ["get", "/appointment/public/:any", PUBLIC],
  ["get", "/appointment/mine", PATIENT],
  ["get", "/appointment/workspace", STAFF],
  ["get", "/appointment/workspace/overview", ADMIN],
  ["post", "/appointment/bulk-cancel", STAFF, (f) => ({ ids: [f.appt] })],
  ["post", "/appointment/scan/resolve", STAFF_SCOPED, (f) => ({ barcode: f.barcode })],
  [
    "post",
    "/appointment/walk-ins",
    STAFF_SCOPED,
    (f) => ({ doctorId: f.doctor, appointmentDate: FUTURE, firstName: "Walk", lastName: "In" }),
  ],
  ["post", "/appointment/:appt/check-in", STAFF_SCOPED],
  ["post", "/appointment/:appt/complete", STAFF_SCOPED],
  ["post", "/appointment/:appt/print", STAFF_SCOPED],
  ["get", "/appointment/:appt/ticket-image?format=qr", OWNER_OR_STAFF_SCOPED],
  ["post", "/appointment/:appt/resend-ticket", OWNER_OR_STAFF_SCOPED],
  ["post", "/appointment/:appt/cancel", OWNER_OR_STAFF_SCOPED],
  ["delete", "/appointment/:appt", OWNER_OR_STAFF_SCOPED],
  ["get", "/appointment", ADMIN],

  // /users
  ["get", "/users", ADMIN],
  ["get", "/users/me", SIGNED_IN],
  ["patch", "/users/me", SIGNED_IN],
  ["delete", "/users/me", PATIENT],
  ["get", "/users/me/export", PATIENT],
  ["post", "/users/me/consent", SIGNED_IN],
  // T56: a patient takes over walk-in profiles under the account's verified email.
  ["get", "/users/me/claimable-profiles", PATIENT],
  ["post", "/users/me/claimable-profiles/:any/decline", PATIENT],
  ["post", "/users/me/claim-walk-in", PATIENT, (ids) => ({ profileId: ids.any })],
  ["get", "/users/staff", ADMIN],
  ["post", "/users/staff", ADMIN],
  ["patch", "/users/staff/:targetStaff", ADMIN],
  ["post", "/users/staff/:targetStaff/activate", ADMIN],
  ["post", "/users/staff/:targetStaff/deactivate", ADMIN],
  ["post", "/users/staff/:targetStaff/password", ADMIN],
  ["get", "/users/admins", ADMIN],
  ["post", "/users/admins", ADMIN],
  ["patch", "/users/admins/:targetAdmin", ADMIN],
  ["post", "/users/admins/:targetAdmin/activate", ADMIN],
  ["post", "/users/admins/:targetAdmin/deactivate", ADMIN],
  ["post", "/users/admins/:targetAdmin/demote", ADMIN],
  ["post", "/users/admins/:targetAdmin/password", ADMIN],
  ["get", "/users/audit", ADMIN],
  ["get", "/users/notifications/failed", ADMIN],
  ["post", "/users/notifications/:any/resend", ADMIN],
  ["get", "/users/patient-profiles?q=karim", STAFF],
  ["post", "/users/patient-profiles", STAFF],
  ["post", "/users/patient-profiles/check-duplicates", STAFF],
  ["post", "/users/patient-profiles/:otherProfile/anonymize", ADMIN],
  ["get", "/users/:otherPatientUser", ADMIN],
  ["delete", "/users/:otherPatientUser", ADMIN],
];

// Routes not in the role matrix, with the reason.
const EXCLUDED = {
  "GET /auth/refresh": "cookie session + CSRF, no role (t22)",
  "POST /auth/logout": "cookie session + CSRF, no role (t22)",
};

const ROUTE_MODULES = {
  "/auth": "../routes/authRoutes",
  "/clinic": "../routes/clinicRoutes",
  "/specialties": "../routes/specialtyRoutes",
  "/doctor": "../routes/doctorRoutes",
  "/appointment": "../routes/appointmentRoutes",
  "/users": "../routes/userRoutes",
};

const normalizePath = (route) =>
  route.split("?")[0].replace(/\/+$/, "").replace(/:[A-Za-z]+/g, ":id") || "/";

const registeredRoutes = () =>
  Object.entries(ROUTE_MODULES).flatMap(([prefix, modulePath]) =>
    require(modulePath)
      .stack.filter((layer) => layer.route)
      .flatMap((layer) =>
        Object.keys(layer.route.methods).map(
          (method) => `${method.toUpperCase()} ${normalizePath(prefix + layer.route.path)}`
        )
      )
  );

const token = (user) =>
  jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);

const makeUser = (fields) =>
  User.create({ name: fields.roles ? "Member" : "Patient", password: "x", ...fields });

const makeFixtures = async () => {
  await ClinicConfig.updateOne(
    { singletonKey: "default" },
    { $set: { specialtyMode: "multi" } },
    { upsert: true }
  );
  const [inScope, outScope, otherSpecialty] = await Promise.all(
    ["cardio", "derma", "spare"].map((key) =>
      Specialty.create({ key: `${key}-${uid()}`, name: { fr: key, en: key, ar: key } })
    )
  );
  const schedule = [{ weekday: 1, start: "08:00", end: "12:00" }];
  const doctor = await Doctor.create({
    fullName: "Dr In",
    specialtyId: inScope._id,
    weeklySchedule: schedule,
  });
  const otherDoctor = await Doctor.create({ fullName: "Dr Spare", specialtyId: inScope._id });

  const patientUser = (label) =>
    makeUser({
      email: `${label}-${uid()}@example.com`,
      emailVerified: true,
      consent: { version: 1, acceptedAt: new Date() },
    });
  const patient = await patientUser("p");
  const otherPatient = await patientUser("q");
  const profile = await PatientProfile.create({
    firstName: "Karim",
    lastName: "Ben Ali",
    userId: patient._id,
    email: patient.email,
  });
  await User.updateOne({ _id: patient._id }, { patientProfileId: profile._id });
  const otherProfile = await PatientProfile.create({
    firstName: "Sami",
    userId: otherPatient._id,
    email: otherPatient.email,
  });
  await User.updateOne({ _id: otherPatient._id }, { patientProfileId: otherProfile._id });

  const staffUser = (specialty) =>
    makeUser({ username: `s.${uid()}`, roles: ["staff"], specialtyIds: [specialty._id] });
  const adminUser = () => makeUser({ username: `a.${uid()}`, roles: ["admin"] });
  const [inStaff, outStaff, targetStaff, admin, targetAdmin] = await Promise.all([
    staffUser(inScope),
    staffUser(outScope),
    staffUser(outScope),
    adminUser(),
    adminUser(),
  ]);

  const barcode = `TOKEN-${uid()}`;
  const appt = await Appointment.create({
    barcodeToken: barcode,
    doctorId: doctor._id,
    specialtyId: inScope._id,
    patientProfileId: profile._id,
    bookedByUserId: patient._id,
    appointmentDateUtc: new Date(FUTURE),
    clinicLocalDateKey: "2099-01-05",
    status: "booked",
  });

  return {
    users: { patient, otherPatient, outStaff, inStaff, admin },
    ids: {
      appt: String(appt._id),
      doctor: String(doctor._id),
      otherDoctor: String(otherDoctor._id),
      otherSpecialty: String(otherSpecialty._id),
      otherProfile: String(otherProfile._id),
      otherPatientUser: String(otherPatient._id),
      targetStaff: String(targetStaff._id),
      targetAdmin: String(targetAdmin._id),
      barcode,
      any: oid(),
    },
  };
};

const fillPath = (template, ids) =>
  template.replace(/:([A-Za-z]+)/g, (match, name) => ids[name] ?? match);

const call = (app, method, url, user, body) => {
  let req = request(app)[method](url);
  if (user) req = req.set("Authorization", `Bearer ${token(user)}`);
  return method === "get" ? req : req.send(body ?? {});
};

const outcome = (role, res) => {
  const code = res.body?.data?.code;
  if (role === "anonymous") {
    return res.status === 401 && code === "UNAUTHORIZED" ? "deny" : "allow";
  }
  return res.status === 403 && AUTHZ_CODES.has(code) ? "deny" : "allow";
};

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

describe("T54 authorization matrix (PLAN §4.6)", () => {
  it("has a row (or an excluded entry) for every registered route", () => {
    const covered = new Set([
      ...MATRIX.map(([method, route]) => `${method.toUpperCase()} ${normalizePath(route)}`),
      ...Object.keys(EXCLUDED),
    ]);
    const missing = registeredRoutes().filter((route) => !covered.has(route));
    expect(missing).toEqual([]);
  });

  it.each(MATRIX.map((row) => [`${row[0].toUpperCase()} ${row[1]}`, ...row]))(
    "%s",
    async (_label, method, template, expected, body) => {
      const app = createApp();
      const { users, ids } = await makeFixtures();
      const url = fillPath(template, ids);
      const actual = {};
      // Admin goes last: its calls may change the shared fixtures.
      for (const role of ROLES) {
        const res = await call(app, method, url, users[role], body?.(ids));
        actual[role] = outcome(role, res);
      }
      const want = Object.fromEntries(
        Object.entries(expected).map(([role, allow]) => [role, allow ? "allow" : "deny"])
      );
      expect(actual).toEqual(want);
    }
  );

  // Cookie flags are covered in t16 and login rate limits in t17.
  describe("hardening settings", () => {
    const imageDir = path.join(__dirname, "../images");
    const imageCount = () => fs.readdirSync(imageDir).length;

    it("sets the security headers on API responses, and HSTS in production", async () => {
      const app = createApp();
      const res = await request(app).get("/clinic/public");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("DENY");
      expect(res.headers["referrer-policy"]).toBe("no-referrer");
      expect(res.headers["content-security-policy"]).toBe(
        "default-src 'none'; frame-ancestors 'none'"
      );
      expect(res.headers["x-powered-by"]).toBeUndefined();
      expect(res.headers["strict-transport-security"]).toBeUndefined();

      const previous = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try {
        const prod = await request(app).get("/clinic/public");
        expect(prod.headers["strict-transport-security"]).toBe(
          "max-age=31536000; includeSubDomains"
        );
      } finally {
        process.env.NODE_ENV = previous;
      }
    });

    it("refuses a JSON body over 100 kB", async () => {
      const res = await request(createApp())
        .post("/auth/login")
        .set("Content-Type", "application/json")
        .send(JSON.stringify({ identifier: "a".repeat(110 * 1024), password: "x" }));
      expect(res.status).toBe(413);
      expect(res.body.data.code).toBe("REQUEST_TOO_LARGE");
    });

    it.each([
      ["a file over 1 MB", Buffer.alloc(1024 * 1024 + 1, 0x89), "big.png", "image/png", 413, "REQUEST_TOO_LARGE"],
      ["an SVG", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), "x.svg", "image/svg+xml", 400, "INVALID_FILE_FORMAT"],
      ["a renamed text file", Buffer.from("not an image"), "x.png", "image/png", 400, "INVALID_FILE_FORMAT"],
      ["a non-image type", Buffer.from("plain"), "x.txt", "text/plain", 400, "INVALID_FILE_FORMAT"],
    ])("refuses %s as a logo and keeps no file", async (_label, bytes, filename, contentType, status, code) => {
      const { users } = await makeFixtures();
      const before = imageCount();
      const res = await request(createApp())
        .post("/clinic/logo")
        .set("Authorization", `Bearer ${token(users.admin)}`)
        .attach("logo", bytes, { filename, contentType });
      expect(res.status).toBe(status);
      expect(res.body.data.code).toBe(code);
      expect(imageCount()).toBe(before);
    });
  });

  describe("scoped results for staff", () => {
    it("bulk-cancel refuses an out-of-scope appointment per item", async () => {
      const app = createApp();
      const { users, ids } = await makeFixtures();
      const res = await call(app, "post", "/appointment/bulk-cancel", users.outStaff, {
        ids: [ids.appt],
      });
      expect(res.status).toBe(200);
      expect(res.body.data.results).toEqual([
        expect.objectContaining({ id: ids.appt, ok: false, code: "WRONG_DEPARTMENT" }),
      ]);
      expect((await Appointment.findById(ids.appt)).status).toBe("booked");
    });

    it("workspace and profile search hide out-of-scope data", async () => {
      const app = createApp();
      const { users } = await makeFixtures();
      const listed = async (user) => {
        const res = await call(app, "get", "/appointment/workspace?date=2099-01-05", user);
        expect(res.status).toBe(200);
        return JSON.stringify(res.body.data).includes("Karim");
      };
      expect(await listed(users.inStaff)).toBe(true);
      expect(await listed(users.outStaff)).toBe(false);

      const search = async (user) =>
        (await call(app, "get", "/users/patient-profiles?q=karim", user)).body.data;
      expect(JSON.stringify(await search(users.inStaff))).toContain("Karim");
      expect(JSON.stringify(await search(users.outStaff))).not.toContain("Karim");
    });
  });
});
