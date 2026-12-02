const mongoose = require("mongoose");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const Doctor = require("../models/Doctor");

const SPECIALTY_MODES = ["single", "multi"];
const REQUIRED_LOCALES = ["fr", "en", "ar"];

const normalizeKey = (value) =>
  typeof value === "string"
    ? value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    : "";

const getClinicConfig = async () => {
  let config = await ClinicConfig.findOne({ singletonKey: "default" });
  if (!config) config = await ClinicConfig.create({ singletonKey: "default" });
  return config;
};

const listSpecialties = ({ activeOnly = false } = {}) => {
  const filter = activeOnly ? { active: true } : {};
  return Specialty.find(filter).sort({ displayOrder: 1, "name.en": 1 });
};

const resolveActiveSpecialty = async (value) => {
  const filter = mongoose.Types.ObjectId.isValid(value)
    ? { _id: value }
    : { $or: [{ key: normalizeKey(value) }, { "name.en": value }] };
  const specialty = await Specialty.findOne(filter);
  if (!specialty) {
    const error = new Error("Specialty not found");
    error.code = "SPECIALTY_NOT_FOUND";
    throw error;
  }
  if (!specialty.active) {
    const error = new Error("Specialty is inactive");
    error.code = "SPECIALTY_INACTIVE";
    throw error;
  }
  return specialty;
};

const createSpecialty = async ({ name, key, displayOrder, active = true }) => {
  if (!name || REQUIRED_LOCALES.some((locale) => !String(name[locale] || "").trim())) {
    const error = new Error("All specialty translations are required");
    error.code = "SPECIALTY_REQUIRED_TRANSLATION";
    throw error;
  }
  const normalizedKey = normalizeKey(key || name?.en);
  if (!normalizedKey) {
    const error = new Error("Specialty key is required");
    error.code = "SPECIALTY_REQUIRED_TRANSLATION";
    throw error;
  }
  if (await Specialty.exists({ key: normalizedKey })) {
    const error = new Error("Specialty key already exists");
    error.code = 11000;
    throw error;
  }
  const specialty = await Specialty.create({
    name,
    key: normalizedKey,
    displayOrder,
    active,
    archivedAt: active ? null : new Date(),
  });
  return specialty;
};

const updateSpecialty = async (id, updates) => {
  const patch = { ...updates };
  if (patch.name && REQUIRED_LOCALES.some((locale) => !String(patch.name[locale] || "").trim())) {
    const error = new Error("All specialty translations are required");
    error.code = "SPECIALTY_REQUIRED_TRANSLATION";
    throw error;
  }
  if (patch.key !== undefined) {
    patch.key = normalizeKey(patch.key);
    if (await Specialty.exists({ key: patch.key, _id: { $ne: id } })) {
      const error = new Error("Specialty key already exists");
      error.code = 11000;
      throw error;
    }
  }
  if (patch.active !== undefined) patch.archivedAt = patch.active ? null : new Date();
  return Specialty.findByIdAndUpdate(id, patch, {
    new: true,
    runValidators: true,
  });
};

const deleteSpecialty = async (id) => {
  const specialty = await Specialty.findById(id);
  if (!specialty) return null;
  const referenced = await Doctor.exists({
    $or: [{ specialtyId: id }, { specialty: specialty.name.en }],
  });
  if (referenced) {
    const error = new Error("Specialty is in use");
    error.code = "SPECIALTY_IN_USE";
    throw error;
  }
  await specialty.deleteOne();
  return specialty;
};

const setSpecialtyMode = async (mode) => {
  if (!SPECIALTY_MODES.includes(mode)) {
    const error = new Error("Invalid specialty mode");
    error.code = "SPECIALTY_MODE_INVALID";
    throw error;
  }
  const config = await getClinicConfig();
  if (mode === "single") {
    const active = await Specialty.find({ active: true }).sort({ displayOrder: 1, _id: 1 });
    if (active.length > 1) {
      const error = new Error("Single mode requires at most one active specialty");
      error.code = "SPECIALTY_MODE_INVALID";
      throw error;
    }
    config.defaultSpecialtyId = active[0]?._id || null;
  }
  config.specialtyMode = mode;
  return config.save();
};

module.exports = {
  SPECIALTY_MODES,
  normalizeKey,
  getClinicConfig,
  listSpecialties,
  resolveActiveSpecialty,
  createSpecialty,
  updateSpecialty,
  deleteSpecialty,
  setSpecialtyMode,
};
