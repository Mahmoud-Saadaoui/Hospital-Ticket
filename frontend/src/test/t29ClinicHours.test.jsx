import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import { getClinicDateKey } from "../utils/date";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mocks = vi.hoisted(() => ({
  getPublicClinic: vi.fn(),
  getClinicSettings: vi.fn(),
  updateClinicSettings: vi.fn(),
  uploadClinicLogo: vi.fn(),
  getClinicHours: vi.fn(),
  updateClinicHours: vi.fn(),
  getClinicClosures: vi.fn(),
  createClinicClosure: vi.fn(),
  deleteClinicClosure: vi.fn(),
}));
vi.mock("../api/clinicApi", () => mocks);
// Before any save the page shows the server's conflicts (T41): none here.
vi.mock("../api/workspaceApi", () => ({
  getWorkspace: vi.fn(),
  getScheduleConflicts: vi.fn().mockResolvedValue({
    status: "success",
    data: { items: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } },
  }),
  bulkCancelAppointments: vi.fn(),
}));

const { default: AdminHoursPage } = await import("../pages/admin/AdminHoursPage");

const HOURS = {
  weeklyHours: [
    { weekday: 0, closed: true, open: null, close: null },
    ...[1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, closed: false, open: "08:00", close: "16:00" })),
  ],
  defaultSlotDurationMinutes: 30,
};
const TODAY = getClinicDateKey(new Date());
const CLOSURE = { id: "c1", dateKey: `${TODAY.slice(0, 8)}15`, label: "Holiday" };
const CONFLICT = {
  appointmentId: "a1",
  doctorId: "d1",
  specialtyId: null,
  appointmentDateUtc: "2030-01-07T09:00:00.000Z",
  clinicLocalDateKey: "2030-01-07",
  status: "booked",
  reason: "closed_day",
};

const httpError = (status, data) =>
  Object.assign(new Error("Request failed"), {
    response: { status, data: { status: "fail", data } },
    request: {},
  });

let i18n;
beforeAll(async () => {
  i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    lng: "en",
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
});

const renderPage = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <Theme>
          <MemoryRouter>
            <AdminHoursPage />
          </MemoryRouter>
        </Theme>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage("en");
  document.documentElement.dir = "ltr";
  mocks.getClinicHours.mockResolvedValue({ status: "success", data: { hours: HOURS } });
  mocks.getClinicClosures.mockResolvedValue({ status: "success", data: { closures: [CLOSURE] } });
});

describe("T29 admin hours page: weekly grid", () => {
  it("shows one row per weekday with closed toggle and times", async () => {
    renderPage();
    const monday = await screen.findByTestId("weekday-1");
    expect(within(monday).getByText("Monday")).toBeInTheDocument();
    expect(within(monday).getByLabelText("Monday opening time")).toHaveValue("08:00");
    expect(within(monday).getByLabelText("Monday closing time")).toHaveValue("16:00");
    for (let weekday = 0; weekday < 7; weekday += 1) {
      expect(screen.getByTestId(`weekday-${weekday}`)).toBeInTheDocument();
    }
    const sunday = screen.getByTestId("weekday-0");
    expect(within(sunday).getByRole("checkbox")).toBeChecked();
    expect(within(sunday).getByLabelText("Sunday opening time")).toBeDisabled();
  });

  it("saves all 7 days and lists the returned conflicts", async () => {
    mocks.updateClinicHours.mockResolvedValue({
      status: "success",
      data: { hours: HOURS, conflicts: [CONFLICT] },
    });
    renderPage();
    const saturday = await screen.findByTestId("weekday-6");
    fireEvent.click(within(saturday).getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("Monday closing time"), { target: { value: "12:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(mocks.updateClinicHours).toHaveBeenCalledTimes(1));
    const body = mocks.updateClinicHours.mock.calls[0][0];
    expect(body.defaultSlotDurationMinutes).toBe(30);
    expect(body.weeklyHours.map((day) => day.weekday)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(body.weeklyHours[0]).toEqual({ weekday: 0, closed: true });
    expect(body.weeklyHours[1]).toEqual({ weekday: 1, open: "08:00", close: "12:30" });
    expect(body.weeklyHours[6]).toEqual({ weekday: 6, closed: true });

    const list = await screen.findByTestId("schedule-conflicts");
    expect(within(list).getByText("Appointments in conflict (1)")).toBeInTheDocument();
    expect(within(list).getByText("Clinic closed that weekday")).toBeInTheDocument();
  });

  it("says when there is no conflict after saving", async () => {
    mocks.updateClinicHours.mockResolvedValue({ status: "success", data: { hours: HOURS, conflicts: [] } });
    renderPage();
    await screen.findByTestId("weekday-1");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/No booked appointment conflicts/)).toBeInTheDocument();
  });

  it("refuses an opening time after the closing time without calling the API", async () => {
    renderPage();
    await screen.findByTestId("weekday-2");
    fireEvent.change(screen.getByLabelText("Tuesday opening time"), { target: { value: "17:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await within(screen.getByTestId("weekday-2")).findByText(
        "The opening time must be before the closing time."
      )
    ).toBeInTheDocument();
    expect(mocks.updateClinicHours).not.toHaveBeenCalled();
  });

  it("marks the day the backend refuses", async () => {
    mocks.updateClinicHours.mockRejectedValue(
      httpError(400, {
        title: "Invalid",
        code: "VALIDATION_ERROR",
        errors: [{ field: "weeklyHours.3", message: "open must be before close" }],
      })
    );
    renderPage();
    await screen.findByTestId("weekday-3");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await within(screen.getByTestId("weekday-3")).findByText("These hours are invalid.")
    ).toBeInTheDocument();
  });
});

describe("T29 admin hours page: closures", () => {
  it("shows the month's closures and highlights them in the calendar", async () => {
    renderPage();
    expect(await screen.findByText(/Holiday/)).toBeInTheDocument();
    expect(mocks.getClinicClosures).toHaveBeenCalledWith({
      from: `${TODAY.slice(0, 8)}01`,
      to: expect.stringMatching(new RegExp(`^${TODAY.slice(0, 8)}(28|29|30|31)$`)),
    });
    const day15 = screen.getAllByRole("gridcell").find((cell) => cell.textContent === "15");
    expect(day15).toHaveClass("is-closure");
  });

  it("adds a closure picked in the calendar and shows the conflicts", async () => {
    mocks.createClinicClosure.mockResolvedValue({
      status: "success",
      data: { closure: { id: "c2", dateKey: `${TODAY.slice(0, 8)}20`, label: "" }, conflicts: [CONFLICT] },
    });
    renderPage();
    await screen.findByText(/Holiday/);
    const day20 = screen.getAllByRole("gridcell").find((cell) => cell.textContent === "20");
    fireEvent.click(day20);
    fireEvent.change(screen.getByLabelText("Reason (optional)"), { target: { value: " Maintenance " } });
    fireEvent.click(screen.getByRole("button", { name: "Add closure" }));

    await waitFor(() => expect(mocks.createClinicClosure).toHaveBeenCalledTimes(1));
    expect(mocks.createClinicClosure.mock.calls[0][0]).toEqual({
      dateKey: `${TODAY.slice(0, 8)}20`,
      label: "Maintenance",
    });
    expect(await screen.findByTestId("schedule-conflicts")).toBeInTheDocument();
  });

  it("shows the duplicate-closure error", async () => {
    mocks.createClinicClosure.mockRejectedValue(
      httpError(409, { title: "This date is already a closure", code: "CLOSURE_EXISTS" })
    );
    renderPage();
    await screen.findByText(/Holiday/);
    fireEvent.click(screen.getByRole("button", { name: "Add closure" }));
    expect(await screen.findByText("This date is already a closure.")).toBeInTheDocument();
  });

  it("removes a closure", async () => {
    mocks.deleteClinicClosure.mockResolvedValue({ status: "success", data: { conflicts: [] } });
    renderPage();
    await screen.findByText(/Holiday/);
    fireEvent.click(screen.getByRole("button", { name: /Remove the closure on/ }));
    await waitFor(() => expect(mocks.deleteClinicClosure).toHaveBeenCalledTimes(1));
    expect(mocks.deleteClinicClosure.mock.calls[0][0]).toBe("c1");
    expect(await screen.findByText(/No booked appointment conflicts/)).toBeInTheDocument();
  });
});

describe("T29 admin hours page: Arabic", () => {
  it("renders the page in Arabic", async () => {
    await i18n.changeLanguage("ar");
    renderPage();
    expect(await screen.findByText(ar.clinicHours.weeklyTitle)).toBeInTheDocument();
    expect(screen.getByText(ar.clinicHours.closuresTitle)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ar.clinicHours.addClosure })).toBeInTheDocument();
    expect(within(screen.getByTestId("weekday-1")).getByText("الاثنين")).toBeInTheDocument();
  });
});
