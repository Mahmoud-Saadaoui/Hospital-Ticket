const { fail, safeErrorMetadata } = require("../utils/apiError");
const errorHandler = require("../middleware/errorHandler");
const { configureLogger } = require("../utils/logger");

const createResponse = () => {
  const response = {
    statusCode: null,
    body: null,
    status(code) {
      response.statusCode = code;
      return response;
    },
    json(body) {
      response.body = body;
      return response;
    },
  };
  return response;
};

describe("TASK-04 standardized API errors", () => {
  it("uses the stable fail envelope and default status code", () => {
    const response = createResponse();

    fail(response, 404, "Route not found");

    expect(response.statusCode).toBe(404);
    expect(response.body).toEqual({
      status: "fail",
      data: { title: "Route not found", code: "NOT_FOUND" },
    });
  });

  it("maps malformed JSON to a stable code", () => {
    const response = createResponse();

    errorHandler({ type: "entity.parse.failed" }, {}, response, () => {});

    expect(response.body.data.code).toBe("MALFORMED_JSON");
    expect(response.body.status).toBe("fail");
  });

  it("does not expose the original unexpected error in metadata or response", () => {
    const response = createResponse();
    const lines = [];
    const restoreLogger = configureLogger({ level: "debug", sink: (_line, _level, entry) => lines.push(entry) });
    const error = new Error("secret-like internal detail");
    error.code = "INTERNAL_TEST";

    errorHandler(error, {}, response, () => {});

    expect(response.body).toEqual({
      status: "fail",
      data: {
        title: "Internal server error",
        code: "INTERNAL_SERVER_ERROR",
      },
    });
    restoreLogger();
    expect(lines).toEqual([
      expect.objectContaining({
        level: "error",
        msg: "unhandled request error",
        error: { name: "Error", code: "INTERNAL_TEST", status: null },
      }),
    ]);
    expect(JSON.stringify(lines)).not.toContain("secret-like internal detail");
    expect(safeErrorMetadata(error)).not.toHaveProperty("message");
  });
});
