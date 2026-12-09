const bcrypt = require("bcrypt");
const ClinicConfig = require("../models/ClinicConfig");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
const AdminAuditLog = require("../models/AdminAuditLog");
const { runSetup, getSetupState } = require("../services/setupService");
const { getClinicTimezone } = require("../services/clinicConfigService");
const { parseSetupArgs, runCli } = require("../scripts/setup");

const PASSWORD = "Str0ng-setup-pass";

const ARGV = [
  "--timezone", "America/New_York",
  "--language", "ar",
  "--clinic-name", "Clinique Test",
  "--admin-username", "Owner",
  "--admin-name", "Clinic Owner",
];

const INPUT = {
  timezone: "America/New_York",
  language: "ar",
  clinicName: "Clinique Test",
  adminUsername: "owner",
  adminName: "Clinic Owner",
  adminPassword: PASSWORD,
};

const quietCli = (options) => {
  const lines = [];
  return runCli({ log: (line) => lines.push(line), ...options }).then((result) => ({ result, output: lines.join("\n") }));
};

describe("T25 setup service", () => {
  it("creates the clinic config and the first admin, and sets setupCompletedAt", async () => {
    const result = await runSetup(INPUT);
    expect(result).toMatchObject({ status: "completed", adminCreated: true });

    const config = await ClinicConfig.findOne({ singletonKey: "default" }).lean();
    expect(config.timezone).toBe("America/New_York");
    expect(config.defaultLanguage).toBe("ar");
    expect(config.name).toEqual({ fr: "Clinique Test", en: "Clinique Test", ar: "Clinique Test" });
    expect(config.setupCompletedAt).toBeInstanceOf(Date);
    expect(await getClinicTimezone()).toBe("America/New_York");

    const admin = await User.findOne({ username: "owner" }).select("+password").lean();
    expect(admin.roles).toEqual(["admin"]);
    expect(admin.isActive).toBe(true);
    expect(admin.password).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, admin.password)).toBe(true);

    const actions = (await AdminAuditLog.find().lean()).map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(["clinic.timezone", "admin.create", "clinic.setup"]));
    expect(JSON.stringify(await AdminAuditLog.find().lean())).not.toContain(PASSWORD);
  });

  it("is idempotent: a rerun creates no admin and changes nothing", async () => {
    await runSetup(INPUT);
    const first = await ClinicConfig.findOne().lean();

    const again = await runSetup({ ...INPUT, adminUsername: "other", timezone: "Africa/Tunis", clinicName: "X" });
    expect(again.status).toBe("already_completed");
    expect(again.adminCreated).toBe(false);
    expect(again.state.admins).toEqual([{ username: "owner", isActive: true }]);
    expect(await User.countDocuments({ roles: "admin" })).toBe(1);

    const second = await ClinicConfig.findOne().lean();
    expect(second.timezone).toBe("America/New_York");
    expect(second.name.fr).toBe("Clinique Test");
    expect(second.setupCompletedAt.getTime()).toBe(first.setupCompletedAt.getTime());
  });

  it("does not create a second admin on a database that already has one", async () => {
    await User.create({ name: "Existing", username: "boss", password: "x", roles: ["admin"] });
    const result = await runSetup({ timezone: "Africa/Tunis", language: "fr", clinicName: "C" });
    expect(result).toMatchObject({ status: "completed", adminCreated: false });
    expect(await User.countDocuments({ roles: "admin" })).toBe(1);
    expect((await getSetupState()).completed).toBe(true);
  });

  it.each([
    [{ timezone: "Mars/Olympus" }, "INVALID_TIMEZONE"],
    [{ language: "de" }, "INVALID_LANGUAGE"],
    [{ clinicName: "  " }, "VALIDATION_ERROR"],
    [{ adminUsername: "a b" }, "INVALID_USERNAME"],
    [{ adminName: "" }, "VALIDATION_ERROR"],
    [{ adminPassword: "1234567890" }, "WEAK_PASSWORD"],
    [{ adminPassword: "owner" }, "WEAK_PASSWORD"],
  ])("rejects %o with %s and writes nothing", async (override, code) => {
    await expect(runSetup({ ...INPUT, ...override })).rejects.toMatchObject({ code });
    expect(await ClinicConfig.countDocuments({ setupCompletedAt: { $ne: null } })).toBe(0);
    expect(await User.countDocuments()).toBe(0);
  });

  it("rejects a username already used by a staff account", async () => {
    await User.create({ name: "Desk", username: "owner", password: "x", roles: ["staff"] });
    await expect(runSetup(INPUT)).rejects.toMatchObject({ code: "USERNAME_EXISTS" });
    expect(await User.countDocuments({ roles: "admin" })).toBe(0);
  });

  it("refuses to change the timezone once an appointment exists", async () => {
    await Appointment.collection.insertOne({ status: "booked" });
    await expect(runSetup(INPUT)).rejects.toMatchObject({ code: "TIMEZONE_LOCKED" });
    expect(await User.countDocuments({ roles: "admin" })).toBe(0);
    expect((await getSetupState()).completed).toBe(false);
  });
});

describe("T25 setup command", () => {
  it("parses the documented flags", () => {
    expect(parseSetupArgs(ARGV).input).toEqual({
      timezone: "America/New_York",
      language: "ar",
      clinicName: "Clinique Test",
      adminUsername: "Owner",
      adminName: "Clinic Owner",
    });
  });

  it("refuses unknown flags, --mode, and a password flag", () => {
    expect(() => parseSetupArgs(["--bogus", "1"])).toThrow(/Unknown option/);
    expect(() => parseSetupArgs(["--mode", "multi"])).toThrow(/derived automatically/);
    expect(() => parseSetupArgs(["--admin-password", "x"])).toThrow(/Unknown option/);
  });

  it("reads the password from SETUP_ADMIN_PASSWORD and never prints it", async () => {
    const { result, output } = await quietCli({ argv: ARGV, env: { SETUP_ADMIN_PASSWORD: PASSWORD } });
    expect(result.status).toBe("completed");
    expect(output).toContain('admin "owner" created');
    expect(output).not.toContain(PASSWORD);
    expect(await User.exists({ username: "owner", roles: "admin" })).toBeTruthy();
  });

  it("prompts for missing values and the password when interactive", async () => {
    const answers = {
      "Clinic name: ": "Prompted Clinic",
      "Admin password (hidden): ": PASSWORD,
      "Repeat the admin password: ": PASSWORD,
    };
    const asked = [];
    const askFn = async (question, options = {}) => {
      asked.push([question, Boolean(options.hidden)]);
      return answers[question];
    };
    const argv = ARGV.filter((_, i) => !["--clinic-name", "Clinique Test"].includes(ARGV[i]));
    const { result } = await quietCli({ argv, interactive: true, askFn });
    expect(result.status).toBe("completed");
    expect(asked).toEqual([
      ["Clinic name: ", false],
      ["Admin password (hidden): ", true],
      ["Repeat the admin password: ", true],
    ]);
    expect((await ClinicConfig.findOne().lean()).name.en).toBe("Prompted Clinic");
  });

  it("fails without a password when not interactive, and on mismatched passwords", async () => {
    await expect(quietCli({ argv: ARGV })).rejects.toThrow(/SETUP_ADMIN_PASSWORD/);
    const askFn = async (question) => (question.startsWith("Repeat") ? "different-pass-1" : PASSWORD);
    await expect(quietCli({ argv: ARGV, interactive: true, askFn })).rejects.toThrow(/do not match/);
    expect(await User.countDocuments()).toBe(0);
  });

  it("lists missing flags when not interactive", async () => {
    await expect(quietCli({ argv: ["--timezone", "Africa/Tunis"], env: { SETUP_ADMIN_PASSWORD: PASSWORD } }))
      .rejects.toThrow(/--language, --clinic-name, --admin-username, --admin-name/);
  });

  it("reports the existing state on a rerun", async () => {
    await quietCli({ argv: ARGV, env: { SETUP_ADMIN_PASSWORD: PASSWORD } });
    const { result, output } = await quietCli({ argv: [], env: {} });
    expect(result.status).toBe("already_completed");
    expect(output).toContain("already completed");
    expect(output).toContain("America/New_York");
    expect(output).toContain("owner");
    expect(await User.countDocuments({ roles: "admin" })).toBe(1);
  });
});
