const fs = require("fs/promises");
const httpStatusText = require("../utils/httpStatusText");
const { fail } = require("../utils/apiError");
const clinicConfigService = require("../services/clinicConfigService");

const sendServiceError = (res, error) => {
  if (error instanceof clinicConfigService.ClinicConfigError) {
    return fail(res, error.status, error.message, error.code, error.details);
  }
  throw error;
};

// GET /clinic/public: what any visitor needs before rendering dates (D8).
const getPublic = async (req, res) => {
  const clinic = await clinicConfigService.getPublicClinic();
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

module.exports = { getPublic, getSettings, updateSettings, uploadLogo };
