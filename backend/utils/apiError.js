const STATUS_CODES = {
  400: "INVALID_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "REQUEST_TOO_LARGE",
  429: "RATE_LIMITED",
  500: "INTERNAL_SERVER_ERROR",
};

const getDefaultCode = (status) => STATUS_CODES[status] || "INTERNAL_SERVER_ERROR";

const fail = (
  res,
  status,
  title,
  code = getDefaultCode(status),
  details = {}
) =>
  res.status(status).json({
    status: "fail",
    data: { title, code, ...details },
  });

const safeErrorMetadata = (error) => ({
  name: error?.name || "Error",
  code: error?.code || null,
  status: error?.statusCode || error?.status || null,
});

module.exports = {
  fail,
  getDefaultCode,
  safeErrorMetadata,
};
