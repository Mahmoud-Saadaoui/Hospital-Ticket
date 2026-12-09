const mongoose = require("mongoose");
const ClinicConfig = require("../models/ClinicConfig");
const { DEFAULT_TIMEZONE } = require("../config/clinic");
const { isValidTimeZone } = require("../utils/timezone");
const { recordAdminAction } = require("./auditService");

// The config is read on every booking and date computation, so it is cached.
// Writes through the model drop the cache; the TTL covers other instances.
const CACHE_TTL_MS = 60 * 1000;
let cache = null;

class ClinicConfigError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const invalidateClinicConfigCache = () => {
  cache = null;
};

const loadConfig = async () => {
  const config = await ClinicConfig.findOne({ singletonKey: "default" })
    .select("timezone specialtyMode defaultSpecialtyId")
    .lean();
  return {
    timezone: config?.timezone || DEFAULT_TIMEZONE,
    specialtyMode: config?.specialtyMode || "single",
    defaultSpecialtyId: config?.defaultSpecialtyId || null,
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

// Fields anyone may read (GET /clinic/public). T26 adds name, logo, contact...
const getPublicClinic = async () => {
  const { timezone, specialtyMode, defaultSpecialtyId } = await getCachedClinicConfig();
  return { timezone, specialtyMode, defaultSpecialtyId };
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
      const hasAppointment = await mongoose.model("Appointment").exists({}).session(session);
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
  getClinicTimezone,
  getPublicClinic,
  setClinicTimezone,
  invalidateClinicConfigCache,
};
