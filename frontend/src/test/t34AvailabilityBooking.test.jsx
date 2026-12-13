import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  clinicLocalToUtc,
  endOfMonthKey,
  formatDate,
  getClinicDateKey,
} from "../utils/date";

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
const SLOT_A = "2099-01-02T08:00:00.000Z";
const SLOT_B = "2099-01-02T08:30:00.000Z";
const SLOT_C = "2099-01-03T09:00:00.000Z";

// Free slots on the first and third day of the asked range; the second is full.
let firstDaySlots;
const availabilityFor = (_doctorId, { from }) =>
  Promise.resolve({
    data: {
      days: [
        { date: from, slots: firstDaySlots },
        { date: addDaysToDateKey(from, 1), slots: [] },
        { date: addDaysToDateKey(from, 2), slots: [{ start: SLOT_C, label: "10:00" }] },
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
const enabledDays = () => within(group(en.appointment.date)).getAllByRole("button").filter((b) => !b.disabled);

// Next month always starts on its 1st, so all three mocked days are in view.
const nextMonth = addMonthsToDateKey(today, 1);
const dayLabel = (dateKey) =>
  formatDate(clinicLocalToUtc(dateKey, 12, 0), "en", {
    dateStyle: undefined,
    weekday: "long",
    day: "numeric",
    month: "long",
  });

const openNextMonth = async () => {
  await screen.findByRole("group", { name: en.appointment.date });
  fireEvent.click(screen.getByRole("button", { name: en.availability.nextMonth }));
  await screen.findByRole("button", { name: dayLabel(nextMonth), pressed: false });
};

const pickFirstDay = async () => {
  fireEvent.click(await screen.findByRole("button", { name: dayLabel(today), pressed: false }));
};

beforeEach(() => {
  vi.clearAllMocks();
  firstDaySlots = [
    { start: SLOT_A, label: "09:00" },
    { start: SLOT_B, label: "09:30" },
  ];
  mocks.availability.mockImplementation(availabilityFor);
});

describe("availability-driven booking calendar", () => {
  it("asks the API for the rest of this month and only lets days with free slots be picked", async () => {
    await renderForm();
    await pickFirstDay();
    expect(mocks.availability).toHaveBeenCalledWith("d1", { from: today, to: endOfMonthKey(today) });
    expect(enabledDays().every((b) => b.getAttribute("aria-label") !== dayLabel(addDaysToDateKey(today, 1)))).toBe(true);
    expect(screen.getByRole("button", { name: dayLabel(today) })).toHaveAttribute("aria-pressed", "true");
    expect(within(group(en.appointment.time)).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "09:00",
      "09:30",
    ]);
  });

  it("shows no times until a day is clicked, then the clicked day's times", async () => {
    await renderForm();
    await openNextMonth();
    expect(screen.getByText(en.availability.pickDay)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: en.appointment.time })).toBeNull();
    expect(enabledDays()).toHaveLength(2);
    expect(screen.getByRole("button", { name: dayLabel(addDaysToDateKey(nextMonth, 1)) })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: dayLabel(addDaysToDateKey(nextMonth, 2)) }));
    expect(within(group(en.appointment.time)).getAllByRole("button").map((b) => b.textContent)).toEqual(["10:00"]);
  });

  it("pages by month and cannot go before this month", async () => {
    await renderForm();
    await screen.findByRole("group", { name: en.appointment.date });
    expect(screen.getByRole("button", { name: en.availability.previousMonth })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: en.availability.nextMonth }));
    await waitFor(() =>
      expect(mocks.availability).toHaveBeenLastCalledWith("d1", { from: nextMonth, to: endOfMonthKey(nextMonth) })
    );
    expect(screen.getByRole("button", { name: en.availability.previousMonth })).toBeEnabled();
  });

  it("offers the next month when this month has no free slot", async () => {
    mocks.availability.mockResolvedValue({ data: { days: [{ date: today, slots: [] }] } });
    await renderForm();
    expect(await screen.findByText(en.availability.noDaysInMonth)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: dayLabel(today) })).toBeDisabled();
    expect(screen.getByRole("button", { name: en.appointment.book })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: en.availability.goToNextMonth }));
    await waitFor(() =>
      expect(mocks.availability).toHaveBeenLastCalledWith("d1", { from: nextMonth, to: endOfMonthKey(nextMonth) })
    );
  });

  it.each([
    ["SLOT_BOOKED", en.appointment.booked],
    ["SLOT_NOT_AVAILABLE", en.errors.slotNotAvailable],
  ])("on %s refetches availability, clears the slot and shows a translated message", async (code, message) => {
    mocks.create.mockRejectedValue({ response: { status: 409, data: { status: "fail", data: { code, title: "raw" } } } });
    await renderForm();
    await pickFirstDay();
    fireEvent.click(screen.getByRole("button", { name: "09:00" }));
    // The second fetch no longer has 09:00.
    firstDaySlots = [{ start: SLOT_B, label: "09:30" }];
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
    await pickFirstDay();
    fireEvent.click(screen.getByRole("button", { name: "09:30" }));
    fireEvent.click(screen.getByRole("button", { name: en.appointment.book }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][0]).toEqual({ doctorId: "d1", appointmentDate: SLOT_B });
  });

  it("renders in Arabic with left-to-right times", async () => {
    await renderForm("ar");
    await screen.findByRole("group", { name: ar.appointment.date });
    expect(screen.getByRole("button", { name: ar.availability.nextMonth })).toBeInTheDocument();
    const firstDay = await waitFor(() => {
      const button = within(group(ar.appointment.date)).getAllByRole("button").find((b) => !b.disabled);
      expect(button).toBeTruthy();
      return button;
    });
    fireEvent.click(firstDay);
    const time = within(group(ar.appointment.time)).getByText("09:00");
    expect(time.closest("bdi")).toHaveAttribute("dir", "ltr");
  });
});
