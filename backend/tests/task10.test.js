const {
  CSRF_COOKIE,
  CSRF_HEADER,
  createCsrfToken,
  requireCsrf,
} = require("../middleware/csrfProtection");

const createRequest = ({ cookieToken, headerToken, origin } = {}) => ({
  cookies: cookieToken ? { [CSRF_COOKIE]: cookieToken } : {},
  get(name) {
    if (name.toLowerCase() === "origin") return origin;
    if (name.toLowerCase() === CSRF_HEADER) return headerToken;
    if (name.toLowerCase() === "referer") return undefined;
    return undefined;
  },
});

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

describe("TASK-10 CSRF protection", () => {
  it("generates unpredictable tokens", () => {
    expect(createCsrfToken()).toHaveLength(64);
    expect(createCsrfToken()).not.toBe(createCsrfToken());
  });

  it("rejects a missing or mismatched double-submit token", () => {
    const response = createResponse();
    requireCsrf(
      createRequest({
        cookieToken: "a".repeat(64),
        headerToken: "b".repeat(64),
      }),
      response,
      () => {}
    );

    expect(response.statusCode).toBe(403);
    expect(response.body.data.code).toBe("CSRF_FAILED");
  });

  it("accepts a matching token from an allowed origin", () => {
    const token = createCsrfToken();
    const response = createResponse();
    let called = false;

    requireCsrf(
      createRequest({
        cookieToken: token,
        headerToken: token,
        origin: "http://localhost:5173",
      }),
      response,
      () => {
        called = true;
      }
    );

    expect(called).toBe(true);
    expect(response.body).toBe(null);
  });
});
