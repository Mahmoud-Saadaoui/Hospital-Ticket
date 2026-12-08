const httpStatusText = require("../utils/httpStatusText");
const { fail } = require("../utils/apiError");
const ticketService = require("../services/ticketService");

const actorFrom = (req) => ({ userId: req.userId, roles: req.roles || [], user: req.user });

const handleError = (error, res, next) =>
  error.status && error.code ? fail(res, error.status, error.message, error.code) : next(error);

/**
 * @desc Resend the ticket email (owner, staff in scope, admin)
 * @rout POST /appointment/:id/resend-ticket
 */
const resendTicket = async (req, res, next) => {
  try {
    const ticket = await ticketService.resendTicket({
      appointmentId: req.params.id,
      actor: actorFrom(req),
      locale: req.language || "fr",
    });
    return res.json({ status: httpStatusText.SUCCESS, data: { ticket } });
  } catch (error) {
    return handleError(error, res, next);
  }
};

/**
 * @desc Ticket barcode image (PNG), generated on demand from the token
 * @rout GET /appointment/:id/ticket-image?format=qr|code128
 * @access private (owner, staff in scope, admin)
 */
const getTicketImage = async (req, res, next) => {
  try {
    const png = await ticketService.getTicketImage({
      appointmentId: req.params.id,
      format: req.query.format,
      actor: actorFrom(req),
    });
    // The token never changes, so the image can be cached, but only privately.
    res.set("Cache-Control", "private, max-age=86400");
    return res.type("png").send(png);
  } catch (error) {
    return handleError(error, res, next);
  }
};

module.exports = { resendTicket, getTicketImage };
