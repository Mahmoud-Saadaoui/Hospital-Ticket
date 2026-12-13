const mongoose = require("mongoose");
const ClinicConfig = require("../models/ClinicConfig");
const { DEFAULT_TIMEZONE } = require("../config/clinic");
const { DEFAULT_PRIVACY_POLICY, MAX_PRIVACY_POLICY_LENGTH } = require("../config/privacyPolicy");
const { isValidTimeZone } = require("../utils/timezone");
const { recordAdminAction } = require("./auditService");
const cloudinary = require("../utils/cloudinary");
const { safeErrorMetadata } = require("../utils/apiError");
const { logger } = require("../utils/logger");

// The config is read on every booking and date computation, so it is cached.
// Writes through the model drop the cache; the TTL covers other instances.
const CACHE_TTL_MS = 60 * 1000;
let cache = null;

class ClinicConfigError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const LOCALES = ["fr", "en", "ar"];

// T42: the stored text per language, or the shipped template when empty.
const toPrivacyPolicy = (config) => ({
  ...Object.fromEntries(
    LOCALES.map((locale) => [
      locale,
      config?.privacyPolicy?.[locale]?.trim() ? config.privacyPolicy[locale] : DEFAULT_PRIVACY_POLICY[locale],
    ])
  ),
  version: config?.privacyPolicy?.version || 1,
});

const invalidateClinicConfigCache = () => {
  cache = null;
};

const loadConfig = async () => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("timezone specialtyMode defaultSpecialtyId name logo.url contact defaultLanguage emailSenderName privacyPolicy")
    .lean();
  return {
    timezone: config?.timezone || DEFAULT_TIMEZONE,
    specialtyMode: config?.specialtyMode || "single",
    defaultSpecialtyId: config?.defaultSpecialtyId || null,
    name: Object.fromEntries(LOCALES.map((locale) => [locale, config?.name?.[locale] || ""])),
    logo: { url: config?.logo?.url || "" },
    contact: {
      phone: config?.contact?.phone || "",
      email: config?.contact?.email || "",
      address: config?.contact?.address || "",
    },
    defaultLanguage: config?.defaultLanguage || "fr",
    // Admin-only; never part of getPublicClinic.
    emailSenderName: config?.emailSenderName || "",
    privacyPolicy: toPrivacyPolicy(config),
  };
};

const getCachedClinicConfig = async ({ now = Date.now() } = {}) => {
  if (cache && cache.expiresAt > now) return cache.value;
  const pending = loadConfig();
  cache = { value: pending, expiresAt: now + CACHE_TTL_MS };
  try {
    return await pending;
  } catch (error) {
    if (cache?.value === pending) cache = null;
    throw error;
  }
};

// The single accessor for the clinic timezone (replaces the old constant).
const getClinicTimezone = async () => (await getCachedClinicConfig()).timezone;

// Fields anyone may read (GET /clinic/public). An explicit list: admin-only
// settings (sender name, cutoffs, reminders, logo publicId) never leak here.
const getPublicClinic = async () => {
  const { timezone, specialtyMode, defaultSpecialtyId, name, logo, contact, defaultLanguage, privacyPolicy } =
    await getCachedClinicConfig();
  return { timezone, specialtyMode, defaultSpecialtyId, name, logo, contact, defaultLanguage, privacyPolicy };
};

// T42: the version a patient must have accepted to book. Read without the
// cache so a version raised on another instance applies at once.
const getPrivacyPolicyVersion = async () => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("privacyPolicy.version")
    .lean();
  return config?.privacyPolicy?.version || 1;
};

// T27: what outgoing emails show. The name is in the requested locale, falling
// back to the default language and then to any filled name.
const getClinicBranding = async (locale) => {
  const { name, logo, defaultLanguage, emailSenderName } = await getCachedClinicConfig();
  const order = [locale, defaultLanguage, ...LOCALES];
  const localizedName = order.map((key) => name[key]).find(Boolean) || "";
  return { name: localizedName, logoUrl: logo.url, senderName: emailSenderName };
};

// ---------------------------------------------------------------------------
// T26: admin settings (GET/PATCH /clinic/settings, POST /clinic/logo)
// ---------------------------------------------------------------------------

const MAX_NAME_LENGTH = 120;
const MAX_ADDRESS_LENGTH = 300;
const MAX_SENDER_LENGTH = 80;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 ().-]{4,24}$/;
// A sender name goes into the From header: no line breaks or address syntax.
const SENDER_FORBIDDEN = /[\r\n<>"@]/;

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const textRule = (max, check) => (value) => {
  if (typeof value !== "string") return "Must be a string";
  const trimmed = value.trim();
  if (trimmed.length > max) return `At most ${max} characters`;
  if (trimmed && check) return check(trimmed);
  return null;
};

const intRule = (min, max) => (value) =>
  Number.isInteger(value) && value >= min && value <= max
    ? null
    : `Must be an integer between ${min} and ${max}`;

// Every editable path and its rule. Anything else in the body is refused.
const SETTINGS_RULES = {
  "name.fr": textRule(MAX_NAME_LENGTH),
  "name.en": textRule(MAX_NAME_LENGTH),
  "name.ar": textRule(MAX_NAME_LENGTH),
  "contact.phone": textRule(30, (v) => (PHONE_PATTERN.test(v) ? null : "Invalid phone number")),
  "contact.email": textRule(254, (v) => (EMAIL_PATTERN.test(v) ? null : "Invalid email address")),
  "contact.address": textRule(MAX_ADDRESS_LENGTH),
  defaultLanguage: (v) => (LOCALES.includes(v) ? null : `Must be one of ${LOCALES.join(", ")}`),
  emailSenderName: textRule(MAX_SENDER_LENGTH, (v) =>
    SENDER_FORBIDDEN.test(v) ? "Must not contain line breaks, quotes, < > or @" : null
  ),
  cancellationCutoffHours: intRule(0, 720),
  noShowGraceMinutes: intRule(0, 1440),
  remindersEnabled: (v) => (typeof v === "boolean" ? null : "Must be true or false"),
  retentionYears: intRule(1, 50),
  // T42: an empty text falls back to the shipped template.
  "privacyPolicy.fr": textRule(MAX_PRIVACY_POLICY_LENGTH),
  "privacyPolicy.en": textRule(MAX_PRIVACY_POLICY_LENGTH),
  "privacyPolicy.ar": textRule(MAX_PRIVACY_POLICY_LENGTH),
  "privacyPolicy.version": intRule(1, 1000000),
};
const GROUPS = ["name", "contact", "privacyPolicy"];

const normalize = (value) => (typeof value === "string" ? value.trim() : value);

// Returns { values: { path: value }, errors: [{ field, message }] }.
const parseSettingsPatch = (body) => {
  if (!isPlainObject(body)) {
    return { values: {}, errors: [{ field: "body", message: "Must be an object" }] };
  }
  const entries = [];
  const errors = [];
  for (const [key, value] of Object.entries(body)) {
    if (GROUPS.includes(key)) {
      if (!isPlainObject(value)) {
        errors.push({ field: key, message: "Must be an object" });
        continue;
      }
      for (const [sub, subValue] of Object.entries(value)) entries.push([`${key}.${sub}`, subValue]);
    } else {
      entries.push([key, value]);
    }
  }
  const values = {};
  for (const [field, value] of entries) {
    const rule = SETTINGS_RULES[field];
    const message = rule ? rule(value) : "Unknown field";
    if (message) errors.push({ field, message });
    else values[field] = normalize(value);
  }
  if (!errors.length && !Object.keys(values).length) {
    errors.push({ field: "body", message: "No setting to update" });
  }
  return { values, errors };
};

const validationError = (errors) =>
  new ClinicConfigError(400, "VALIDATION_ERROR", "Invalid clinic settings", { errors });

const toAdminSettings = (config) => ({
  name: Object.fromEntries(LOCALES.map((locale) => [locale, config?.name?.[locale] || ""])),
  logo: { url: config?.logo?.url || "" },
  contact: {
    phone: config?.contact?.phone || "",
    email: config?.contact?.email || "",
    address: config?.contact?.address || "",
  },
  defaultLanguage: config?.defaultLanguage || "fr",
  emailSenderName: config?.emailSenderName || "",
  cancellationCutoffHours: config?.cancellationCutoffHours ?? 24,
  noShowGraceMinutes: config?.noShowGraceMinutes ?? 60,
  remindersEnabled: Boolean(config?.remindersEnabled),
  retentionYears: config?.retentionYears ?? 5,
  privacyPolicy: toPrivacyPolicy(config),
  // Read-only here: changed only through setClinicTimezone (D8).
  timezone: config?.timezone || DEFAULT_TIMEZONE,
});

const findOrCreateConfig = async (session) => {
  let config = await ClinicConfig.findOne({ singletonKey: "default" }).session(session);
  if (!config) {
    [config] = await ClinicConfig.create([{ singletonKey: "default" }], { session });
  }
  return config;
};

const getClinicSettings = async () => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" }).lean();
  return toAdminSettings(config);
};

const updateClinicSettings = async ({ patch, actorId = null }) => {
  const { values, errors } = parseSettingsPatch(patch);
  if (errors.length) throw validationError(errors);

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const config = await findOrCreateConfig(session);
      const currentVersion = config.get("privacyPolicy.version") || 1;
      if (values["privacyPolicy.version"] !== undefined && values["privacyPolicy.version"] < currentVersion) {
        throw validationError([
          { field: "privacyPolicy.version", message: "The policy version can only go up" },
        ]);
      }
      // Saving the shipped template unchanged keeps the field empty, so a
      // later template update still reaches this clinic.
      for (const locale of LOCALES) {
        const path = `privacyPolicy.${locale}`;
        if (values[path] !== undefined && values[path] === DEFAULT_PRIVACY_POLICY[locale].trim()) {
          values[path] = "";
        }
      }
      const changed = Object.keys(values).filter((path) => (config.get(path) ?? "") !== values[path]);
      for (const path of changed) config.set(path, values[path]);
      if (LOCALES.every((locale) => !config.get(`name.${locale}`))) {
        throw validationError([{ field: "name", message: "At least one language needs a name" }]);
      }
      if (changed.length) {
        await config.save({ session });
        await recordAdminAction({
          actorUserId: actorId,
          action: "clinic.settings_update",
          targetType: "ClinicConfig",
          targetId: config._id,
          meta: { fields: changed },
        }, { session });
      }
      result = config;
    });
    return toAdminSettings(result);
  } finally {
    invalidateClinicConfigCache();
    await session.endSession();
  }
};

// Upload first, then point the config at the new logo, then delete the old
// one. A failed save removes the new upload; a failed delete is only logged.
const updateClinicLogo = async ({ filePath, actorId = null }) => {
  let uploaded;
  try {
    uploaded = await cloudinary.cloudinaryUploadImg(filePath, { resourceType: "image" });
  } catch (error) {
    logger.error("clinic logo upload failed", { error: safeErrorMetadata(error) });
    throw new ClinicConfigError(502, "LOGO_UPLOAD_FAILED", "The logo could not be uploaded");
  }
  if (!uploaded?.secure_url || !uploaded?.public_id) {
    throw new ClinicConfigError(502, "LOGO_UPLOAD_FAILED", "The logo could not be uploaded");
  }

  const removeQuietly = async (publicId, label) => {
    try {
      await cloudinary.cloudinaryDeleteImg(publicId, { resourceType: "image" });
    } catch (error) {
      logger.error(label, { error: safeErrorMetadata(error) });
    }
  };

  const session = await mongoose.startSession();
  let previousPublicId = null;
  try {
    await session.withTransaction(async () => {
      const config = await findOrCreateConfig(session);
      previousPublicId = config.logo?.publicId || null;
      config.logo = { url: uploaded.secure_url, publicId: uploaded.public_id };
      await config.save({ session });
      await recordAdminAction({
        actorUserId: actorId,
        action: "clinic.logo_update",
        targetType: "ClinicConfig",
        targetId: config._id,
        meta: { replaced: Boolean(previousPublicId) },
      }, { session });
    });
  } catch (error) {
    await removeQuietly(uploaded.public_id, "Orphan clinic logo cleanup failed");
    throw error;
  } finally {
    invalidateClinicConfigCache();
    await session.endSession();
  }

  if (previousPublicId && previousPublicId !== uploaded.public_id) {
    await removeQuietly(previousPublicId, "Previous clinic logo delete failed");
  }
  return { logo: { url: uploaded.secure_url } };
};

// D8: the timezone can change only while no appointment exists.
const setClinicTimezone = async ({ timezone, actorId = null }) => {
  if (!isValidTimeZone(timezone)) {
    throw new ClinicConfigError(400, "INVALID_TIMEZONE", "Invalid timezone");
  }
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      let config = await ClinicConfig.findOne({ singletonKey: "default" }).session(session);
      if (!config) {
        [config] = await ClinicConfig.create([{ singletonKey: "default" }], { session });
      }
      if (config.timezone === timezone) {
        result = config;
        return;
      }
      // Required here, not at the top: models/Appointment requires this file.
      // mongoose.model("Appointment") alone failed (MissingSchemaError) when
      // nothing had loaded the model yet, e.g. `npm run setup` (found by T52).
      const Appointment = require("../models/Appointment");
      const hasAppointment = await Appointment.exists({}).session(session);
      if (hasAppointment) {
        throw new ClinicConfigError(
          409,
          "TIMEZONE_LOCKED",
          "The timezone cannot change once an appointment exists"
        );
      }
      const previous = config.timezone;
      config.timezone = timezone;
      await config.save({ session });
      await recordAdminAction({
        actorUserId: actorId,
        action: "clinic.timezone",
        targetType: "ClinicConfig",
        targetId: config._id,
        meta: { from: previous, to: timezone },
      }, { session });
      result = config;
    });
    return result;
  } finally {
    invalidateClinicConfigCache();
    await session.endSession();
  }
};

module.exports = {
  ClinicConfigError,
  CACHE_TTL_MS,
  getCachedClinicConfig,
  getClinicTimezone,
  getPublicClinic,
  getPrivacyPolicyVersion,
  getClinicBranding,
  getClinicSettings,
  updateClinicSettings,
  updateClinicLogo,
  parseSettingsPatch,
  setClinicTimezone,
  invalidateClinicConfigCache,
};
