const multer = require("multer");
const { fail, safeErrorMetadata } = require("../utils/apiError");
const { logger } = require("../utils/logger");

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err?.type === "entity.parse.failed") {
    return fail(res, 400, "Malformed JSON", "MALFORMED_JSON");
  }

  if (err?.type === "entity.too.large") {
    return fail(res, 413, "Request body is too large", "REQUEST_TOO_LARGE");
  }

  if (err instanceof multer.MulterError) {
    return fail(
      res,
      err.code === "LIMIT_FILE_SIZE" ? 413 : 400,
      err.code === "LIMIT_FILE_SIZE" ? "File is too large" : "Invalid file upload",
      err.code === "LIMIT_FILE_SIZE" ? "REQUEST_TOO_LARGE" : "INVALID_FILE_FORMAT"
    );
  }

  if (err?.message === "Unsupported file Format") {
    return fail(res, 400, "Invalid file format", "INVALID_FILE_FORMAT");
  }

  if (err?.name === "ValidationError") {
    return fail(res, 400, "Validation failed", "VALIDATION_ERROR", {
      errors: Object.values(err.errors).map(({ path, message }) => ({
        field: path,
        message,
      })),
    });
  }

  if (err?.name === "CastError") {
    return fail(res, 400, "Invalid identifier", "INVALID_ID");
  }

  if (err?.code === 11000) {
    return fail(res, 409, "Resource already exists", "CONFLICT");
  }

  logger.error("unhandled request error", { error: safeErrorMetadata(err) });
  return fail(res, 500, "Internal server error", "INTERNAL_SERVER_ERROR");
};

module.exports = errorHandler;
