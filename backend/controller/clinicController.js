const fs = require("fs/promises");
const httpStatusText = require("../utils/httpStatusText");
const { fail } = require("../utils/apiError");
const clinicConfigService = require("../services/clinicConfigService");
const clinicScheduleService = require("../services/clinicScheduleService");
const { getGoogleClientId } = require("../services/googleAuthService");

const sendServiceError = (res, error) => {
  if (error instanceof clinicConfigService.ClinicConfigError) {
    return fail(res, error.status, error.message, error.code, error.details);
  }
  throw error;
};

// GET /clinic/public: what any visitor needs before rendering dates (D8).
const getPublic = async (req, res) => {
  const clinic = {
    ...(await clinicConfigService.getPublicClinic()),
    // T37: the public OAuth client ID; null hides the Google button.
    googleClientId: getGoogleClientId(),
  };
  res.json({ status: httpStatusText.SUCCESS, data: { clinic } });
};

// GET /clinic/settings (admin)
const getSettings = async (req, res) => {
  const settings = await clinicConfigService.getClinicSettings();
  res.json({ status: httpStatusText.SUCCESS, data: { settings } });
};

// PATCH /clinic/settings (admin)
const updateSettings = async (req, res) => {
  try {
    const settings = await clinicConfigService.updateClinicSettings({
      patch: req.body,
      actorId: req.userId,
    });
    return res.json({ status: httpStatusText.SUCCESS, data: { settings } });
  } catch (error) {
    return sendServiceError(res, error);
  }
};

// POST /clinic/logo (admin), multipart field "logo"
const uploadLogo = async (req, res) => {
  if (!req.file) {
    return fail(res, 400, "Send a logo image", "NO_PHOTO");
  }
  try {
    const { logo } = await clinicConfigService.updateClinicLogo({
      filePath: req.file.path,
      actorId: req.userId,
    });
    return res.json({ status: httpStatusText.SUCCESS, data: { logo } });
  } catch (error) {
    return sendServiceError(res, error);
  } finally {
    await fs.unlink(req.file.path).catch(() => {});
  }
};

// T28: the service throws ClinicConfigError for every expected failure.
const handle = (work) => async (req, res) => {
  try {
    const data = await work(req);
    return res.status(data.statusCode || 200).json({
      status: httpStatusText.SUCCESS,
      data: data.body,
    });
  } catch (error) {
    return sendServiceError(res, error);
  }
};

// GET /clinic/hours (admin)
const getHours = handle(async () => ({
  body: { hours: await clinicScheduleService.getClinicHours() },
}));

// PUT /clinic/hours (admin): returns { hours, conflicts }
const updateHours = handle(async (req) => ({
  body: await clinicScheduleService.updateClinicHours({ body: req.body, actorId: req.userId }),
}));

// GET /clinic/closures?from=&to= (admin)
const listClosures = handle(async (req) => ({
  body: {
    closures: await clinicScheduleService.listClosures({
      from: typeof req.query.from === "string" ? req.query.from : undefined,
      to: typeof req.query.to === "string" ? req.query.to : undefined,
    }),
  },
}));

// POST /clinic/closures (admin): returns { closure, conflicts }
const createClosure = handle(async (req) => ({
  statusCode: 201,
  body: await clinicScheduleService.createClosure({ body: req.body, actorId: req.userId }),
}));

// DELETE /clinic/closures/:id (admin): returns { conflicts }
const deleteClosure = handle(async (req) => ({
  body: await clinicScheduleService.deleteClosure({ id: req.params.id, actorId: req.userId }),
}));

module.exports = {
  getPublic,
  getSettings,
  updateSettings,
  uploadLogo,
  getHours,
  updateHours,
  listClosures,
  createClosure,
  deleteClosure,
};
