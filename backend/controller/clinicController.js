const httpStatusText = require("../utils/httpStatusText");
const clinicConfigService = require("../services/clinicConfigService");

// GET /clinic/public: what any visitor needs before rendering dates (D8).
const getPublic = async (req, res) => {
  const clinic = await clinicConfigService.getPublicClinic();
  res.json({ status: httpStatusText.SUCCESS, data: { clinic } });
};

module.exports = { getPublic };
