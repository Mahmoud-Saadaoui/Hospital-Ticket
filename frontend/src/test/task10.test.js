import { describe, expect, it } from "vitest";
import getApiError from "../utils/apiError";

describe("TASK-10 CSRF frontend error mapping", () => {
  it("maps CSRF failures to a translated error key", () => {
    const error = {
      response: {
        status: 403,
        data: {
          status: "fail",
          data: { title: "CSRF validation failed", code: "CSRF_FAILED" },
        },
      },
    };

    expect(getApiError(error).translationKey).toBe("errors.csrfFailed");
  });
});
