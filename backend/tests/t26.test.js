const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const ClinicConfig = require("../models/ClinicConfig");
const AdminAuditLog = require("../models/AdminAuditLog");
const cloudinary = require("../utils/cloudinary");
const { createApp } = require("../app");

const SECRET = "x".repeat(40);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);

const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

const createUser = async (roles) =>
  User.create({
    name: "User",
    username: `u-${uid()}`,
    password: await bcrypt.hash("Correct-Horse-9", 4),
    roles,
    ...(roles.includes("patient") ? { email: `p-${uid()}@example.com` } : {}),
  });

const as = (user) => {
  const app = createApp();
  const token = jwt.sign({ userInfo: { id: user._id } }, process.env.ACCESS_TOKEN_SECRET);
  const auth = (req) => req.set("Authorization", `Bearer ${token}`);
  return {
    app,
    get: (url) => auth(request(app).get(url)),
    patch: (url, body) => auth(request(app).patch(url)).send(body),
    upload: (url, buffer, filename = "logo.png", contentType = "image/png") =>
      auth(request(app).post(url)).attach("logo", buffer, { filename, contentType }),
  };
};

const VALID_PATCH = {
  name: { fr: "Clinique Test", en: "Test Clinic", ar: "عيادة تجريبية" },
  contact: { phone: "+216 71 000 000", email: "Contact@Clinic.example", address: "1 rue Test" },
  defaultLanguage: "ar",
  emailSenderName: "Clinique Test",
  cancellationCutoffHours: 12,
  noShowGraceMinutes: 30,
  remindersEnabled: true,
};

let uploadSpy;
let deleteSpy;
let uploads;

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
});

beforeEach(() => {
  uploads = 0;
  uploadSpy = vi.spyOn(cloudinary, "cloudinaryUploadImg").mockImplementation(async () => {
    uploads += 1;
    return { secure_url: `https://cdn.example/logo-${uploads}.png`, public_id: `logo-${uploads}` };
  });
  deleteSpy = vi.spyOn(cloudinary, "cloudinaryDeleteImg").mockResolvedValue({ result: "ok" });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("T26 clinic settings access", () => {
  it("is admin-only", async () => {
    const staff = as(await createUser(["staff"]));
    const patient = as(await createUser(["patient"]));
    for (const client of [staff, patient]) {
      expect((await client.get("/clinic/settings")).status).toBe(403);
      expect((await client.patch("/clinic/settings", { defaultLanguage: "en" })).status).toBe(403);
      expect((await client.upload("/clinic/logo", PNG)).status).toBe(403);
    }
    const anonymous = request(createApp());
    expect((await anonymous.get("/clinic/settings")).status).toBe(401);
    expect((await anonymous.patch("/clinic/settings").send({ defaultLanguage: "en" })).status).toBe(401);
    expect(uploadSpy).not.toHaveBeenCalled();
    expect(await ClinicConfig.countDocuments()).toBe(0);
  });
});

describe("T26 PATCH /clinic/settings", () => {
  it("saves every setting, audits field names only, and refreshes the public endpoint", async () => {
    const admin = await createUser(["admin"]);
    const client = as(admin);

    // Warm the cache, then update: the public view must change at once.
    const before = await request(client.app).get("/clinic/public");
    expect(before.body.data.clinic.name.fr).toBe("");

    const res = await client.patch("/clinic/settings", VALID_PATCH);
    expect(res.status).toBe(200);
    expect(res.body.data.settings).toMatchObject({
      ...VALID_PATCH,
      contact: { ...VALID_PATCH.contact, email: "contact@clinic.example" },
    });

    const settings = await client.get("/clinic/settings");
    expect(settings.body.data.settings.cancellationCutoffHours).toBe(12);
    expect(settings.body.data.settings.remindersEnabled).toBe(true);

    const pub = await request(client.app).get("/clinic/public");
    expect(pub.status).toBe(200);
    expect(pub.body.data.clinic).toMatchObject({
      name: VALID_PATCH.name,
      defaultLanguage: "ar",
      contact: { phone: "+216 71 000 000", address: "1 rue Test" },
    });

    const [entry] = await AdminAuditLog.find({ action: "clinic.settings_update" }).lean();
    expect(String(entry.actorUserId)).toBe(String(admin._id));
    expect(entry.meta.fields).toEqual(expect.arrayContaining(["name.fr", "contact.email", "remindersEnabled"]));
    expect(JSON.stringify(entry)).not.toContain("+216");
    expect(JSON.stringify(entry)).not.toContain("clinic.example");
  });

  it("accepts a partial update and leaves other fields alone", async () => {
    const client = as(await createUser(["admin"]));
    await client.patch("/clinic/settings", VALID_PATCH);
    const res = await client.patch("/clinic/settings", { name: { en: "Renamed" } });
    expect(res.status).toBe(200);
    expect(res.body.data.settings.name).toEqual({ ...VALID_PATCH.name, en: "Renamed" });
    expect(res.body.data.settings.noShowGraceMinutes).toBe(30);
  });

  it("returns VALIDATION_ERROR per field and changes nothing", async () => {
    const client = as(await createUser(["admin"]));
    await client.patch("/clinic/settings", VALID_PATCH);
    const res = await client.patch("/clinic/settings", {
      name: { fr: "x".repeat(121) },
      contact: { email: "not-an-email", phone: "abc" },
      defaultLanguage: "de",
      emailSenderName: "Evil\r\nBcc: someone",
      cancellationCutoffHours: -1,
      noShowGraceMinutes: 2.5,
      remindersEnabled: "yes",
      timezone: "America/New_York",
    });
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe("VALIDATION_ERROR");
    const fields = res.body.data.errors.map((e) => e.field).sort();
    expect(fields).toEqual([
      "cancellationCutoffHours",
      "contact.email",
      "contact.phone",
      "defaultLanguage",
      "emailSenderName",
      "name.fr",
      "noShowGraceMinutes",
      "remindersEnabled",
      "timezone",
    ]);
    const settings = (await client.get("/clinic/settings")).body.data.settings;
    expect(settings.defaultLanguage).toBe("ar");
    expect(settings.cancellationCutoffHours).toBe(12);
  });

  it("refuses to clear every clinic name and an empty body", async () => {
    const client = as(await createUser(["admin"]));
    await client.patch("/clinic/settings", VALID_PATCH);
    const cleared = await client.patch("/clinic/settings", { name: { fr: "", en: "", ar: "" } });
    expect(cleared.status).toBe(400);
    expect(cleared.body.data.errors).toEqual([expect.objectContaining({ field: "name" })]);
    const empty = await client.patch("/clinic/settings", {});
    expect(empty.status).toBe(400);
    expect(empty.body.data.code).toBe("VALIDATION_ERROR");
  });
});

describe("T26 GET /clinic/public", () => {
  it("exposes only the public fields", async () => {
    const client = as(await createUser(["admin"]));
    await client.patch("/clinic/settings", VALID_PATCH);
    await client.upload("/clinic/logo", PNG);
    const { clinic } = (await request(client.app).get("/clinic/public")).body.data;
    expect(Object.keys(clinic).sort()).toEqual([
      "contact",
      "defaultLanguage",
      "defaultSpecialtyId",
      "googleClientId",
      "logo",
      "name",
      "privacyPolicy",
      "specialtyMode",
      "timezone",
    ]);
    expect(clinic.logo).toEqual({ url: "https://cdn.example/logo-1.png" });
  });
});

describe("T26 POST /clinic/logo", () => {
  it("uploads to Cloudinary and deletes the previous logo", async () => {
    const admin = await createUser(["admin"]);
    const client = as(admin);
    const first = await client.upload("/clinic/logo", PNG);
    expect(first.status).toBe(200);
    expect(first.body.data.logo).toEqual({ url: "https://cdn.example/logo-1.png" });
    expect(deleteSpy).not.toHaveBeenCalled();

    const second = await client.upload("/clinic/logo", PNG);
    expect(second.status).toBe(200);
    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).toHaveBeenCalledWith("logo-1", { resourceType: "image" });

    const config = await ClinicConfig.findOne().lean();
    expect(config.logo).toEqual({ url: "https://cdn.example/logo-2.png", publicId: "logo-2" });
    expect(await AdminAuditLog.countDocuments({ action: "clinic.logo_update" })).toBe(2);
  });

  it("refuses non-images, fake images, and files over 1 MB", async () => {
    const client = as(await createUser(["admin"]));
    const text = await client.upload("/clinic/logo", Buffer.from("hello"), "logo.txt", "text/plain");
    expect(text.status).toBe(400);
    expect(text.body.data.code).toBe("INVALID_FILE_FORMAT");

    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const fake = await client.upload("/clinic/logo", svg, "logo.svg", "image/svg+xml");
    expect(fake.status).toBe(400);
    expect(fake.body.data.code).toBe("INVALID_FILE_FORMAT");

    const big = Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]);
    const tooLarge = await client.upload("/clinic/logo", big);
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body.data.code).toBe("REQUEST_TOO_LARGE");

    const missing = await client.get("/clinic/settings");
    expect(missing.body.data.settings.logo.url).toBe("");
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it("reports LOGO_UPLOAD_FAILED and keeps the current logo when Cloudinary fails", async () => {
    const client = as(await createUser(["admin"]));
    await client.upload("/clinic/logo", PNG);
    uploadSpy.mockRejectedValueOnce(new Error("network down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await client.upload("/clinic/logo", PNG);
    expect(res.status).toBe(502);
    expect(res.body.data.code).toBe("LOGO_UPLOAD_FAILED");
    const config = await ClinicConfig.findOne().lean();
    expect(config.logo.publicId).toBe("logo-1");
    expect(deleteSpy).not.toHaveBeenCalled();
  });
});
