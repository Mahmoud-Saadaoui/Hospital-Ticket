import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import { addDaysToDateKey, getClinicDateKey } from "../utils/date";

const mocks = vi.hoisted(() => ({ availability: vi.fn(), create: vi.fn() }));

vi.mock("../api/doctorsApi", () => ({ getDoctorAvailability: mocks.availability }));
vi.mock("../api/appointmentsApi", () => ({ createAppointment: mocks.create }));
vi.mock("../hooks/useAuth", () => ({ default: () => ({ isAuthenticated: true, user: { id: "p1" } }) }));
vi.mock("../hooks/useTicket", () => ({
  useResendTicket: () => ({ mutate: vi.fn(), error: null }),
  useTicketImage: () => ({ data: undefined }),
}));

const { default: AppointmentBookingForm } = await import("../components/appointments/AppointmentBookingForm");

const today = getClinicDateKey(new Date());
const day1 = addDaysToDateKey(today, 1);
const day2 = addDaysToDateKey(today, 2);
const day3 = addDaysToDateKey(today, 3);
const SLOT_A = "2099-01-02T08:00:00.000Z";
const SLOT_B = "2099-01-02T08:30:00.000Z";
const SLOT_C = "2099-01-03T09:00:00.000Z";

const availabilityWith = (day1Slots) => ({
  data: {
    days: [
      { date: day1, slots: day1Slots },
      { date: day2, slots: [] },
      { date: day3, slots: [{ start: SLOT_C, label: "10:00" }] },
    ],
  },
});

const renderForm = async (language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <div dir={language === "ar" ? "rtl" : "ltr"}>
            <AppointmentBookingForm doctorId="d1" />
          </div>
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>
  );
};

const group = (name) => screen.getByRole("group", { name });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.availability.mockResolvedValue(
    availabilityWith([
      { start: SLOT_A, label: "09:00" },
      { start: SLOT_B, label: "09:30" },
    ])
  );
});

describe("T34 availability-driven booking", () => {
  it("asks the API for a window from today and lists only days with free slots", async () => {
    await renderForm();
    const days = await screen.findAllByRole("button", { pressed: true });
    expect(mocks.availability).toHaveBeenCalledWith("d1", { from: today, to: addDaysToDateKey(today, 13) });

    const dayButtons = within(group(en.appointment.date)).getAllByRole("button");
    expect(dayButtons).toHaveLength(2); // day2 has no slot, so it is not offered
    expect(days[0]).toBe(dayButtons[0]);
    expect(within(group(en.appointment.time)).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "09:00",
      "09:30",
    ]);

    fireEvent.click(dayButtons[1]);
    expect(within(group(en.appointment.time)).getAllByRole("button").map((b) => b.textContent)).toEqual(["10:00"]);
  });

  it("pages to the next dates and cannot go before today", async () => {
    await renderForm();
    await screen.findByRole("group", { name: en.appointment.date });
    expect(screen.getByRole("button", { name: en.availability.previous })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: en.availability.next }));
    await waitFor(() =>
      expect(mocks.availability).toHaveBeenLastCalledWith("d1", {
        from: addDaysToDateKey(today, 14),
        to: addDaysToDateKey(today, 27),
      })
    );
    expect(screen.getByRole("button", { name: en.availability.previous })).toBeEnabled();
  });

  it("shows an empty message when no day has a free slot", async () => {
    mocks.availability.mockResolvedValue({ data: { days: [{ date: day1, slots: [] }] } });
    await renderForm();
    expect(await screen.findByText(en.availability.noDays)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: en.appointment.book })).toBeDisabled();
  });

  it.each([
    ["SLOT_BOOKED", en.appointment.booked],
    ["SLOT_NOT_AVAILABLE", en.errors.slotNotAvailable],
  ])("on %s refetches availability, clears the slot and shows a translated message", async (code, message) => {
    mocks.create.mockRejectedValue({ response: { status: 409, data: { status: "fail", data: { code, title: "raw" } } } });
    await renderForm();
    fireEvent.click(await screen.findByRole("button", { name: "09:00" }));
    // The second fetch no longer has 09:00.
    mocks.availability.mockResolvedValue(availabilityWith([{ start: SLOT_B, label: "09:30" }]));
    fireEvent.click(screen.getByRole("button", { name: en.appointment.book }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText("raw")).toBeNull();
    await waitFor(() => expect(screen.queryByRole("button", { name: "09:00" })).toBeNull());
    expect(mocks.availability).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "09:30" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: en.appointment.book })).toBeDisabled();
  });

  it("books the chosen slot start as returned by the API", async () => {
    mocks.create.mockResolvedValue({ data: { appointment: null } });
    await renderForm();
    fireEvent.click(await screen.findByRole("button", { name: "09:30" }));
    fireEvent.click(screen.getByRole("button", { name: en.appointment.book }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][0]).toEqual({ doctorId: "d1", appointmentDate: SLOT_B });
  });

  it("renders in Arabic with left-to-right times", async () => {
    await renderForm("ar");
    expect(await screen.findByRole("group", { name: ar.appointment.date })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ar.availability.next })).toBeInTheDocument();
    const time = within(group(ar.appointment.time)).getByText("09:00");
    expect(time.closest("bdi")).toHaveAttribute("dir", "ltr");
  });
});
