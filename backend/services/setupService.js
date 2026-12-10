const ClinicConfig = require("../models/ClinicConfig");
const User = require("../models/User");
const { USERNAME_PATTERN } = User;
const { isValidTimeZone } = require("../utils/timezone");
const { assertPasswordPolicy } = require("./passwordPolicy");
const { setClinicTimezone } = require("./clinicConfigService");
const { createAdmin } = require("./adminService");
const { recordAdminAction } = require("./auditService");

// Install-time onboarding (D3, D8, D14): clinic config plus the first admin.
const SUPPORTED_LANGUAGES = ["fr", "en", "ar"];
const MAX_NAME_LENGTH = 120;

class SetupError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SetupError";
    this.code = code;
  }
}

const text = (value) => (typeof value === "string" ? value.trim() : "");

// Never includes the password or any contact data.
const getSetupState = async () => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("timezone defaultLanguage specialtyMode name setupCompletedAt")
    .lean();
  const admins = await User.find({ roles: "admin" }).select("username isActive").lean();
  return {
    completed: Boolean(config?.setupCompletedAt),
    setupCompletedAt: config?.setupCompletedAt || null,
    timezone: config?.timezone || null,
    defaultLanguage: config?.defaultLanguage || null,
    specialtyMode: config?.specialtyMode || null,
    clinicName: config?.name?.fr || config?.name?.en || config?.name?.ar || "",
    admins: admins.map(({ username, isActive }) => ({ username, isActive })),
  };
};

// Validates everything before any write, so a bad input leaves the DB untouched.
const validateSetupInput = (input = {}, { requireAdmin }) => {
  const timezone = text(input.timezone);
  if (!isValidTimeZone(timezone)) {
    throw new SetupError("INVALID_TIMEZONE", "--timezone must be an IANA timezone, e.g. Africa/Tunis");
  }
  const language = text(input.language).toLowerCase();
  if (!SUPPORTED_LANGUAGES.includes(language)) {
    throw new SetupError("INVALID_LANGUAGE", `--language must be one of ${SUPPORTED_LANGUAGES.join(", ")}`);
  }
  const clinicName = text(input.clinicName);
  if (!clinicName || clinicName.length > MAX_NAME_LENGTH) {
    throw new SetupError("VALIDATION_ERROR", `--clinic-name is required (at most ${MAX_NAME_LENGTH} characters)`);
  }
  const values = { timezone, language, clinicName };
  if (!requireAdmin) return values;

  const adminUsername = text(input.adminUsername).toLowerCase();
  if (!USERNAME_PATTERN.test(adminUsername)) {
    throw new SetupError(
      "INVALID_USERNAME",
      "--admin-username must be 3-32 characters: lowercase letters, digits, dot, dash or underscore"
    );
  }
  const adminName = text(input.adminName);
  if (!adminName || adminName.length > MAX_NAME_LENGTH) {
    throw new SetupError("VALIDATION_ERROR", `--admin-name is required (at most ${MAX_NAME_LENGTH} characters)`);
  }
  try {
    assertPasswordPolicy(input.adminPassword, { username: adminUsername });
  } catch {
    throw new SetupError(
      "WEAK_PASSWORD",
      "The admin password must have at least 10 characters, not only digits, and differ from the username"
    );
  }
  return { ...values, adminUsername, adminName, adminPassword: input.adminPassword };
};

/**
 * Idempotent. Once setupCompletedAt is set, a rerun only reports the state.
 * If an admin already exists (a database from before T25), no admin is created.
 * Returns { status: "already_completed" | "completed", adminCreated, state }.
 */
const runSetup = async (input = {}) => {
  const before = await getSetupState();
  if (before.completed) {
    return { status: "already_completed", adminCreated: false, state: before };
  }
  const requireAdmin = before.admins.length === 0;
  const values = validateSetupInput(input, { requireAdmin });
  if (requireAdmin && (await User.exists({ username: values.adminUsername }))) {
    throw new SetupError("USERNAME_EXISTS", "Username already exists");
  }

  // Refuses (TIMEZONE_LOCKED) if appointments already exist in another zone.
  await setClinicTimezone({ timezone: values.timezone });

  let admin = null;
  if (requireAdmin) {
    admin = await createAdmin({
      name: values.adminName,
      username: values.adminUsername,
      password: values.adminPassword,
      createdByUserId: null,
    });
  }

  // The filter on setupCompletedAt makes a concurrent second run a no-op.
  const config = await ClinicConfig.findOneAndUpdate(
    { singletonKey: "default", setupCompletedAt: null },
    {
      $set: {
        name: { fr: values.clinicName, en: values.clinicName, ar: values.clinicName },
        defaultLanguage: values.language,
        setupCompletedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  );
  if (config) {
    await recordAdminAction({
      actorUserId: admin?._id || null,
      action: "clinic.setup",
      targetType: "ClinicConfig",
      targetId: config._id,
      meta: { timezone: values.timezone, defaultLanguage: values.language, adminCreated: Boolean(admin) },
    });
  }

  return {
    status: config ? "completed" : "already_completed",
    adminCreated: Boolean(admin),
    state: await getSetupState(),
  };
};

module.exports = {
  SUPPORTED_LANGUAGES,
  SetupError,
  getSetupState,
  runSetup,
  validateSetupInput,
};
