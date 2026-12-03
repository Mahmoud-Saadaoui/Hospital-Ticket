const httpStatusText = require("../utils/httpStatusText");
const {
  resolveScannedAppointment,
  checkInAppointment,
} = require("../services/scanService");

const fail = (res, status, title, code, details = {}) =>
  res.status(status).json({
    status: httpStatusText.FAIL,
    data: { title, code, ...details },
  });

const handleError = (error, res, next) => {
  const statuses = {
    INVALID_BARCODE: 400,
    CHECK_IN_NOT_ALLOWED: 400,
    ALREADY_COMPLETED: 409,
    ALREADY_CANCELLED: 409,
    ALREADY_NO_SHOW: 409,
    WRONG_DEPARTMENT: 403,
    APPOINTMENT_NOT_FOUND: 404,
  };
  if (statuses[error.code]) {
    return fail(res, statuses[error.code], error.message, error.code, {
      doctor: error.doctor,
      specialty: error.specialty,
    });
  }
  return next(error);
};

const resolve = async (req, res, next) => {
  try {
    const projection = await resolveScannedAppointment(req.body.barcode, {
      actor: req.user,
    });
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { appointment: projection },
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

const checkIn = async (req, res, next) => {
  try {
    const appointment = await checkInAppointment(req.params.id, {
      barcode: req.body.barcode,
      actorUserId: req.userId,
      actor: req.user,
    });
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { appointment },
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

module.exports = { resolve, checkIn };
