const httpStatusText = require("../utils/httpStatusText");
const { fail } = require("../utils/apiError");
const { completeAppointment } = require("../services/completionService");

const STATUSES = {
  APPOINTMENT_NOT_FOUND: 404,
  WRONG_DEPARTMENT: 403,
  DOCTOR_OUT_OF_SCOPE: 403,
  COMPLETION_NOT_ALLOWED: 409,
  FOLLOW_UP_REQUIRED_DATA: 400,
  APPOINTMENT_DATE_IN_PAST: 400,
  FOLLOW_UP_SLOT_BOOKED: 409,
  SLOT_NOT_AVAILABLE: 409,
};

const complete = async (req, res, next) => {
  const followUp = req.body?.followUp;
  if (followUp !== undefined && followUp !== null && typeof followUp !== "object") {
    return fail(res, 400, "Follow-up data is incomplete", "FOLLOW_UP_REQUIRED_DATA");
  }
  try {
    const result = await completeAppointment(req.params.id, {
      actorUserId: req.userId,
      actor: req.user,
      followUp: followUp || null,
    });
    return res.json({
      status: httpStatusText.SUCCESS,
      data: {
        appointment: { id: result.appointment._id, status: result.appointment.status },
        followUp: result.followUp
          ? {
              id: result.followUp._id,
              status: result.followUp.status,
              doctorId: result.followUp.doctorId,
              appointmentDate: result.followUp.appointmentDateUtc,
            }
          : null,
      },
    });
  } catch (error) {
    if (STATUSES[error.code]) {
      return fail(res, STATUSES[error.code], error.message, error.code);
    }
    return next(error);
  }
};

module.exports = { complete };
