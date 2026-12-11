import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Toaster from "../components/common/Toaster";
import queryClient from "../config/queryClient";
import { resetToasts, toast } from "../utils/toast";

describe("toasts", () => {
  afterEach(() => {
    act(() => resetToasts());
    vi.useRealTimers();
  });

  it("shows an error as an alert and a success as a status, then closes on click", () => {
    render(<Toaster />);
    act(() => {
      toast.error("Boom");
      toast.success("Saved");
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Boom");
    expect(screen.getByRole("status")).toHaveTextContent("Saved");

    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not stack the same message twice and dismisses itself", () => {
    vi.useFakeTimers();
    render(<Toaster />);
    act(() => {
      toast.success("Saved");
      toast.success("Saved");
    });
    expect(screen.getAllByRole("status")).toHaveLength(1);
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("toasts a mutation error only when the mutation opts in", async () => {
    render(<Toaster />);
    const error = { response: { status: 409, data: { data: { title: "Taken", code: "CONFLICT" } } } };
    const run = (meta) =>
      queryClient
        .getMutationCache()
        .build(queryClient, { mutationFn: () => Promise.reject(error), meta })
        .execute()
        .catch(() => {});

    await act(() => run(undefined));
    expect(screen.queryByRole("alert")).toBeNull();

    await act(() => run({ errorToast: true }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
