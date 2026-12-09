import { afterEach, describe, expect, it, vi } from "vitest";
import axiosInstance from "../api/axiosInstance";
import { refresh } from "../api/authApi";

describe("T22 refresh is single-flight", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parallel refresh calls (StrictMode double effect) send one /auth/refresh", async () => {
    let resolveRefresh;
    const get = vi.spyOn(axiosInstance, "get").mockImplementation((url) => {
      if (url === "/auth/csrf") {
        return Promise.resolve({ data: { data: { csrfToken: "csrf" } } });
      }
      return new Promise((resolve) => {
        resolveRefresh = () => resolve({ data: { data: { accessToken: "a1" } } });
      });
    });

    const first = refresh();
    const second = refresh();
    await vi.waitFor(() => expect(resolveRefresh).toBeTypeOf("function"));
    resolveRefresh();

    await expect(first).resolves.toEqual({ data: { accessToken: "a1" } });
    await expect(second).resolves.toEqual({ data: { accessToken: "a1" } });
    const refreshCalls = get.mock.calls.filter(([url]) => url === "/auth/refresh");
    expect(refreshCalls).toHaveLength(1);
  });

  it("a later refresh starts a new call once the first one settled", async () => {
    const get = vi.spyOn(axiosInstance, "get").mockResolvedValue({
      data: { data: { csrfToken: "csrf", accessToken: "a2" } },
    });
    await refresh();
    await refresh();
    const refreshCalls = get.mock.calls.filter(([url]) => url === "/auth/refresh");
    expect(refreshCalls).toHaveLength(2);
  });
});
