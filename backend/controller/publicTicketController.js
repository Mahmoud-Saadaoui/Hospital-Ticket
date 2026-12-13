const httpStatusText = require("../utils/httpStatusText");
const { fail } = require("../utils/apiError");
const { getPublicTicket } = require("../services/publicTicketService");

// T55: GET /appointment/public/:token, no auth. Every miss is the same 404.
const getTicket = async (req, res, next) => {
  try {
    const ticket = await getPublicTicket(req.params.token);
    return res.json({ status: httpStatusText.SUCCESS, data: { ticket } });
  } catch (error) {
    if (error.code === "APPOINTMENT_NOT_FOUND") {
      return fail(res, 404, "Appointment not found", "APPOINTMENT_NOT_FOUND");
    }
    return next(error);
  }
};

module.exports = { getTicket };
