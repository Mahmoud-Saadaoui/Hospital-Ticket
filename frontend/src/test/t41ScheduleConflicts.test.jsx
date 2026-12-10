import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mocks = vi.hoisted(() => ({
  getWorkspace: vi.fn(),
  getScheduleConflicts: vi.fn(),
  bulkCancelAppointments: vi.fn(),
}));
vi.mock("../api/workspaceApi", () => mocks);

const doctorMocks = vi.hoisted(() => ({
  getDoctor: vi.fn(),
  getDoctorSchedule: vi.fn(),
  getDoctorAbsences: vi.fn(),
  updateDoctorSchedule: vi.fn(),
  createDoctorAbsence: vi.fn(),
  deleteDoctorAbsence: vi.fn(),
}));
vi.mock("../api/doctorsApi", () => doctorMocks);

const clinicMocks = vi.hoisted(() => ({ getClinicHours: vi.fn(), getPublicClinic: vi.fn() }));
vi.mock("../api/clinicApi", () => clinicMocks);

const { default: ScheduleConflictsPanel } = await import("../components/schedule/ScheduleConflictsPanel");
const { default: AdminDoctorSchedulePage } = await import("../pages/admin/AdminDoctorSchedulePage");

const item = (id, overrides = {}) => ({
  _id: id,
  appointmentDate: "2099-03-03T09:00:00.000Z",
  status: "booked",
  patient: { profileId: `p-${id}`, name: `Patient ${id}`, phone: "*****456" },
  doctor: { _id: "d1", fullName: "Dr Amal" },
  conflictReason: "absence",
  ...overrides,
});
const page = (items) => ({
  status: "success",
  data: { items, pagination: { page: 1, limit: 100, total: items.length, totalPages: 1 } },
});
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

const renderUi = (ui, path = "/") => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <Theme>
          <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
        </Theme>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage("en");
  document.documentElement.dir = "ltr";
});

describe("T41 conflicts panel", () => {
  it("lists the server's conflicts with patient, doctor and reason", async () => {
    mocks.getScheduleConflicts.mockResolvedValue(
      page([item("a1"), item("a2", { conflictReason: "closure" })])
    );
    renderUi(<ScheduleConflictsPanel />);
    const panel = await screen.findByTestId("schedule-conflicts");
    expect(within(panel).getByText("Appointments in conflict with the schedule (2)")).toBeInTheDocument();
    expect(within(panel).getByText("Patient a1")).toBeInTheDocument();
    expect(within(panel).getAllByText("Dr Amal")).toHaveLength(2);
    expect(within(panel).getByText("Doctor absent")).toBeInTheDocument();
    expect(within(panel).getByText("Closure day")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel selected (0)" })).toBeDisabled();
  });

  it("is hidden when nothing conflicts", async () => {
    mocks.getScheduleConflicts.mockResolvedValue(page([]));
    const { container } = renderUi(<ScheduleConflictsPanel />);
    await waitFor(() => expect(mocks.getScheduleConflicts).toHaveBeenCalled());
    expect(container.querySelector("[data-testid='schedule-conflicts']")).toBeNull();
  });

  it("cancels the selected rows after confirmation and reports failures per row", async () => {
    mocks.getScheduleConflicts.mockResolvedValue(page([item("a1"), item("a2"), item("a3")]));
    mocks.bulkCancelAppointments.mockResolvedValue({
      status: "success",
      data: {
        results: [
          { id: "a1", ok: true },
          { id: "a3", ok: false, code: "INVALID_STATUS_TRANSITION", message: "x" },
        ],
        cancelled: 1,
        failed: 1,
      },
    });
    renderUi(<ScheduleConflictsPanel />);
    await screen.findByTestId("schedule-conflicts");

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all appointments" }));
    fireEvent.click(within(screen.getByTestId("conflict-a2")).getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText("Cancellation reason (optional, internal)"), {
      target: { value: " Doctor on leave " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel selected (2)" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Cancel 2 appointments?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel appointments" }));

    await waitFor(() => expect(mocks.bulkCancelAppointments).toHaveBeenCalledTimes(1));
    expect(mocks.bulkCancelAppointments.mock.calls[0][0]).toEqual({
      ids: ["a1", "a3"],
      reason: "Doctor on leave",
    });
    expect(await screen.findByText("1 cancelled, 1 failed.")).toBeInTheDocument();
    const failed = screen.getByTestId("conflict-a3");
    expect(within(failed).getByRole("alert")).toHaveTextContent(en.errors.invalidStatusTransition);
    expect(within(screen.getByTestId("conflict-a1")).getByRole("checkbox")).toBeDisabled();
    // The list is refreshed from the server after the cancel.
    await waitFor(() => expect(mocks.getScheduleConflicts).toHaveBeenCalledTimes(2));
  });

  it("shows the request error when the whole call is refused", async () => {
    mocks.getScheduleConflicts.mockResolvedValue(page([item("a1")]));
    mocks.bulkCancelAppointments.mockRejectedValue(
      httpError(400, { title: "Invalid", code: "VALIDATION_ERROR" })
    );
    renderUi(<ScheduleConflictsPanel />);
    await screen.findByTestId("schedule-conflicts");
    fireEvent.click(within(screen.getByTestId("conflict-a1")).getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel selected (1)" }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel appointments" })
    );
    expect(await screen.findByText(en.errors.invalidRequest)).toBeInTheDocument();
  });

  it("doctor schedule page shows this doctor's conflicts before any save", async () => {
    mocks.getScheduleConflicts.mockResolvedValue(page([item("a1")]));
    doctorMocks.getDoctor.mockResolvedValue({ status: "success", data: { doctor: { _id: "d1" } } });
    doctorMocks.getDoctorSchedule.mockResolvedValue({
      status: "success",
      data: { schedule: { weeklySchedule: [], slotDurationMinutes: null } },
    });
    doctorMocks.getDoctorAbsences.mockResolvedValue({ status: "success", data: { absences: [] } });
    clinicMocks.getClinicHours.mockResolvedValue({
      status: "success",
      data: {
        hours: {
          weeklyHours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, closed: false, open: "08:00", close: "16:00" })),
          defaultSlotDurationMinutes: 30,
        },
      },
    });
    renderUi(
      <Routes>
        <Route path="/admin/doctors/:id/schedule" element={<AdminDoctorSchedulePage />} />
      </Routes>,
      "/admin/doctors/d1/schedule"
    );
    expect(await screen.findByText("Patient a1")).toBeInTheDocument();
    expect(mocks.getScheduleConflicts).toHaveBeenCalledWith({ doctorId: "d1", limit: 100 });
  });

  it("renders in Arabic", async () => {
    await i18n.changeLanguage("ar");
    document.documentElement.dir = "rtl";
    mocks.getScheduleConflicts.mockResolvedValue(page([item("a1")]));
    renderUi(<ScheduleConflictsPanel />);
    const panel = await screen.findByTestId("schedule-conflicts");
    expect(within(panel).getByText(ar.clinicHours.reason.absence)).toBeInTheDocument();
    expect(within(panel).getByText(ar.conflicts.patient)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "إلغاء المحدد (0)" })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe("rtl");
  });
});
