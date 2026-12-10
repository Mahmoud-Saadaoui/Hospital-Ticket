const httpStatusText = require("../utils/httpStatusText");
const { fail } = require("../utils/apiError");
const { listWorkspace } = require("../services/workspaceService");
const { getAdminOverview } = require("../services/overviewService");

const STATUSES = {
  VALIDATION_ERROR: 400,
  WRONG_DEPARTMENT: 403,
};

const run = async (req, res, next, { withLegacyKey }) => {
  try {
    const result = await listWorkspace({ actor: req.user, query: req.query });
    const data = withLegacyKey ? { ...result, appointments: result.items } : result;
    return res.status(200).json({ status: httpStatusText.SUCCESS, data });
  } catch (error) {
    if (STATUSES[error.code]) {
      return fail(res, STATUSES[error.code], error.message, error.code);
    }
    return next(error);
  }
};

/**
 * @desc Scoped, paginated appointment list for dashboards
 * @rout GET /appointment/workspace?date=&status=&specialtyId=&doctorId=&q=&page=&limit=
 * With conflicts=true: { items (each with conflictReason), pagination } of the
 * upcoming appointments that the current schedule rules no longer allow (T41).
 * @access private (admin, staff)
 */
const getWorkspace = (req, res, next) => run(req, res, next, { withLegacyKey: false });

/**
 * @desc Admin alias of the workspace. Also returns `appointments` (same rows
 * as `items`) for the existing admin page.
 * @rout GET /appointment/
 * @access private (admin)
 */
const getAdminAppointments = (req, res, next) =>
  run(req, res, next, { withLegacyKey: true });

/**
 * @desc T45: today's counts per status and specialty, next 7 days load,
 * 30-day no-show rate, and the setup checklist.
 * @rout GET /appointment/workspace/overview
 * @access private (admin)
 */
const getOverview = async (req, res) => {
  const data = await getAdminOverview();
  return res.status(200).json({ status: httpStatusText.SUCCESS, data });
};

module.exports = { getWorkspace, getAdminAppointments, getOverview };
