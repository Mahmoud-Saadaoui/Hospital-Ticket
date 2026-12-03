const httpStatusText = require("../utils/httpStatusText");
const { printAppointment } = require("../services/printService");

const print = async (req, res, next) => {
  try {
    const payload = await printAppointment(req.params.id, {
      actor: req.user,
      actorUserId: req.userId,
      reason: req.body?.reason,
      workstation: req.body?.workstation,
    });
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { print: payload },
    });
  } catch (error) {
    const statuses = {
      APPOINTMENT_NOT_FOUND: 404,
      WRONG_DEPARTMENT: 403,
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

module.exports = { print };
