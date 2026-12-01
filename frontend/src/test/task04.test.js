import { describe, expect, it } from "vitest";
import getApiError from "../utils/apiError";

describe("TASK-04 frontend API error mapping", () => {
  it("maps standardized codes to translation keys", () => {
    const error = {
      response: {
        status: 400,
        data: {
          status: "fail",
          data: { title: "Malformed JSON", code: "MALFORMED_JSON" },
        },
      },
    };

    expect(getApiError(error).translationKey).toBe("errors.malformedJson");
  });

  it("keeps the status fallback for standardized errors without a code", () => {
    const error = {
      response: {
        status: 429,
        data: { status: "fail", data: { title: "Too many requests" } },
      },
    };

    expect(getApiError(error).translationKey).toBe("errors.tooManyRequests");
  });
});
