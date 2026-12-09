import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/axiosInstance", () => ({
  default: { post: vi.fn(), delete: vi.fn() },
}));

import axiosInstance from "../api/axiosInstance";
import { cancelAppointment } from "../api/appointmentsApi";
import { getApiErrorMessage } from "../utils/apiError";

describe("T03 cancel appointment API", () => {
  beforeEach(() => {
    axiosInstance.post.mockReset();
    axiosInstance.post.mockResolvedValue({ data: { status: "success" } });
  });

  it("posts to /appointment/:id/cancel without a body reason by default", async () => {
    await cancelAppointment("abc");
    expect(axiosInstance.post).toHaveBeenCalledWith("/appointment/abc/cancel", {});
    expect(axiosInstance.delete).not.toHaveBeenCalled();
  });

  it("sends an optional reason", async () => {
    await cancelAppointment({ appointmentId: "abc", reason: "Empêchement" });
    expect(axiosInstance.post).toHaveBeenCalledWith("/appointment/abc/cancel", {
      reason: "Empêchement",
    });
  });

  it("translates CANCELLATION_CUTOFF_PASSED", () => {
    const t = (key) => `t:${key}`;
    const error = {
      response: { status: 409, data: { data: { code: "CANCELLATION_CUTOFF_PASSED" } } },
    };
    expect(getApiErrorMessage(error, "fallback", t)).toBe("t:errors.cancellationCutoffPassed");
  });
});
