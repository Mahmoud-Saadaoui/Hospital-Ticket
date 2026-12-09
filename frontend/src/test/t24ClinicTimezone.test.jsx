// The browser runs in Tokyo; the clinic is in New York. Every date must follow the clinic.
globalThis.process.env.TZ = "Asia/Tokyo";

import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CLINIC_TIMEZONE } from "../config/clinic";
import {
  clinicLocalToUtc,
  formatDateTime,
  formatTime,
  getClinicDateKey,
  getClinicTimeZone,
  setClinicTimeZone,
} from "../utils/date";
import { getAppointmentSlots } from "../utils/appointmentSlots";

const mocks = vi.hoisted(() => ({ getPublicClinic: vi.fn() }));
vi.mock("../api/clinicApi", () => ({ getPublicClinic: mocks.getPublicClinic }));

const { default: ClinicGate } = await import("../components/common/ClinicGate");

const NY = "America/New_York";

const ShowDate = ({ value }) => <p>{formatDateTime(value, "en")}</p>;

const renderGate = (ui) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><ClinicGate>{ui}</ClinicGate></QueryClientProvider>);
};

describe("T24 clinic timezone on the frontend", () => {
  beforeEach(() => setClinicTimeZone(NY));
  afterEach(() => {
    setClinicTimeZone(DEFAULT_CLINIC_TIMEZONE);
    mocks.getPublicClinic.mockReset();
  });

  it("runs with a browser zone different from the clinic zone", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("Asia/Tokyo");
    expect(getClinicTimeZone()).toBe(NY);
  });

  it("formats in the clinic zone, not the browser zone", () => {
    // 2030-03-11T13:00Z is 09:00 in New York (EDT) and 22:00 in Tokyo.
    const instant = "2030-03-11T13:00:00.000Z";
    expect(formatTime(instant, "en-GB")).toBe("09:00");
    expect(formatDateTime(instant, "en")).toBe(
      new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: NY })
        .format(new Date(instant))
    );
    // 2030-03-11T20:00Z is still March 11 in New York but March 12 in Tokyo.
    expect(getClinicDateKey("2030-03-11T20:00:00.000Z")).toBe("2030-03-11");
  });

  it("builds slots in clinic local time across DST", () => {
    expect(clinicLocalToUtc("2030-03-09", 9, 0).toISOString()).toBe("2030-03-09T14:00:00.000Z");
    expect(clinicLocalToUtc("2030-03-11", 9, 0).toISOString()).toBe("2030-03-11T13:00:00.000Z");
    const slots = getAppointmentSlots("2030-03-11", new Date("2030-01-01T00:00:00.000Z"), "en-GB");
    expect(slots).toHaveLength(16);
    expect(slots[0]).toMatchObject({ value: "2030-03-11T12:00:00.000Z", label: "08:00" });
    expect(slots.at(-1).label).toBe("15:30");
  });

  it("ClinicGate applies the timezone from GET /clinic/public before rendering", async () => {
    setClinicTimeZone(DEFAULT_CLINIC_TIMEZONE);
    mocks.getPublicClinic.mockResolvedValue({ data: { clinic: { timezone: NY, specialtyMode: "single" } } });
    renderGate(<ShowDate value="2030-03-11T13:00:00.000Z" />);
    const expected = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: NY })
      .format(new Date("2030-03-11T13:00:00.000Z"));
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(getClinicTimeZone()).toBe(NY);
  });

  it("ClinicGate still renders the app when the request fails", async () => {
    mocks.getPublicClinic.mockRejectedValue(new Error("network"));
    renderGate(<ShowDate value="2030-03-11T13:00:00.000Z" />);
    const expected = new Intl.DateTimeFormat("en", {
      dateStyle: "medium", timeStyle: "short", timeZone: NY,
    }).format(new Date("2030-03-11T13:00:00.000Z"));
    // The zone in place before the failure is kept.
    expect(await screen.findByText(expected)).toBeInTheDocument();
  });

  it("ignores an invalid timezone from the server", () => {
    expect(setClinicTimeZone("Mars/Olympus")).toBe(DEFAULT_CLINIC_TIMEZONE);
  });
});
