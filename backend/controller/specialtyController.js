const httpStatusText = require("../utils/httpStatusText");
const { fail } = require("../utils/apiError");
const service = require("../services/specialtyService");

const getLocale = (req) => {
  const locale = String(req.query.locale || req.headers["accept-language"] || "en")
    .slice(0, 2)
    .toLowerCase();
  return ["fr", "en", "ar"].includes(locale) ? locale : "en";
};

const serialize = (specialty, locale) => {
  const value = specialty.toObject ? specialty.toObject() : specialty;
  return { ...value, localizedName: value.name[locale] };
};

const list = async (req, res) => {
  const [specialties, config] = await Promise.all([
    service.listSpecialties({
    activeOnly: req.query.active === "true",
    }),
    service.getClinicConfig(),
  ]);
  res.json({
    status: httpStatusText.SUCCESS,
    data: {
      specialties: specialties.map((item) => serialize(item, getLocale(req))),
      config: {
        specialtyMode: config.specialtyMode,
        defaultSpecialtyId: config.defaultSpecialtyId,
      },
    },
  });
};

const handleServiceError = (error, res, next) => {
  if (error.code === 11000) return fail(res, 409, "Specialty key already exists", "SPECIALTY_KEY_EXISTS");
  if (error.code === "SPECIALTY_REQUIRED_TRANSLATION") {
    return fail(res, 400, error.message, error.code);
  }
  if (error.code === "SPECIALTY_IN_USE") return fail(res, 409, error.message, error.code);
  if (error.code === "SPECIALTY_MODE_INVALID") return fail(res, 400, error.message, error.code);
  if (error.name === "ValidationError") return fail(res, 400, "Invalid specialty", "VALIDATION_ERROR");
  return next(error);
};

const create = async (req, res, next) => {
  try {
    const specialty = await service.createSpecialty(req.body);
    res.status(201).json({ status: httpStatusText.SUCCESS, data: { specialty: serialize(specialty, getLocale(req)) } });
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

const update = async (req, res, next) => {
  try {
    const specialty = await service.updateSpecialty(req.params.id, req.body);
    if (!specialty) return fail(res, 404, "Specialty not found", "SPECIALTY_NOT_FOUND");
    res.json({ status: httpStatusText.SUCCESS, data: { specialty: serialize(specialty, getLocale(req)) } });
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

const remove = async (req, res, next) => {
  try {
    const specialty = await service.deleteSpecialty(req.params.id);
    if (!specialty) return fail(res, 404, "Specialty not found", "SPECIALTY_NOT_FOUND");
    res.json({ status: httpStatusText.SUCCESS, data: { specialty: null } });
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

const updateMode = async (req, res, next) => {
  try {
    const config = await service.setSpecialtyMode(req.body.mode);
    res.json({ status: httpStatusText.SUCCESS, data: { config } });
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

module.exports = { list, create, update, remove, updateMode };
