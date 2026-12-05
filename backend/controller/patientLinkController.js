const httpStatusText = require("../utils/httpStatusText");
const { linkPatientProfile } = require("../services/patientLinkService");

const link = async (req, res, next) => {
  try {
    if (!req.roles?.includes("admin") && !req.roles?.includes("staff")) {
      return res.status(403).json({
        status: httpStatusText.FAIL,
        data: { title: "Forbidden", code: "FORBIDDEN" },
      });
    }
    const profile = await linkPatientProfile(req.params.id, {
      ...req.body,
      actorUserId: req.userId,
    });
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { patientProfile: profile },
    });
  } catch (error) {
    const statuses = {
      IN_PERSON_LINK_REQUIRED: 400,
      ATTESTATION_REQUIRED: 400,
      INVALID_IDENTITY_LINK: 400,
      IDENTITY_LINK_NOT_FOUND: 404,
      PROFILE_ALREADY_LINKED: 409,
      USER_ALREADY_LINKED: 409,
    };
    if (statuses[error.code]) {
      return res.status(statuses[error.code]).json({
        status: httpStatusText.FAIL,
        data: { title: error.message, code: error.code },
      });
    }
    return next(error);
  }
};

module.exports = { link };
