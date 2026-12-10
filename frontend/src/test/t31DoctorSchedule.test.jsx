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
import { getClinicDateKey } from "../utils/date";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const doctorMocks = vi.hoisted(() => ({
  getPublicDoctors: vi.fn(),
  getPublicDoctor: vi.fn(),
  createDoctor: vi.fn(),
  getDoctors: vi.fn(),
  getDoctor: vi.fn(),
  getDoctorPatients: vi.fn(),
  updateDoctor: vi.fn(),
  deleteDoctor: vi.fn(),
  suspendDoctor: vi.fn(),
  reactivateDoctor: vi.fn(),
  uploadDoctorImage: vi.fn(),
  getDoctorSchedule: vi.fn(),
  updateDoctorSchedule: vi.fn(),
  getDoctorAbsences: vi.fn(),
  createDoctorAbsence: vi.fn(),
  deleteDoctorAbsence: vi.fn(),
}));
vi.mock("../api/doctorsApi", () => doctorMocks);

const clinicMocks = vi.hoisted(() => ({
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
vi.mock("../api/clinicApi", () => clinicMocks);
// Before any save the page shows the server's conflicts (T41): none here.
vi.mock("../api/workspaceApi", () => ({
  getWorkspace: vi.fn(),
  getScheduleConflicts: vi.fn().mockResolvedValue({
    status: "success",
    data: { items: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } },
  }),
  bulkCancelAppointments: vi.fn(),
}));

const { default: AdminDoctorSchedulePage } = await import("../pages/admin/AdminDoctorSchedulePage");
const { default: DoctorTable } = await import("../components/doctors/DoctorTable");

const DOCTOR_ID = "d1";
const HOURS = {
  weeklyHours: [
    { weekday: 0, closed: true, open: null, close: null },
    ...[1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, closed: false, open: "08:00", close: "16:00" })),
  ],
  defaultSlotDurationMinutes: 30,
};
const SCHEDULE = {
  weeklySchedule: [
    { weekday: 1, start: "08:00", end: "12:00" },
    { weekday: 1, start: "13:00", end: "16:00" },
  ],
  slotDurationMinutes: null,
};
const TODAY = getClinicDateKey(new Date());
const ABSENCE = { id: "ab1", doctorId: DOCTOR_ID, startDate: "2099-03-02", endDate: "2099-03-06", reason: "Leave" };
const CONFLICT = {
  appointmentId: "a1",
  doctorId: DOCTOR_ID,
  specialtyId: null,
  appointmentDateUtc: "2099-03-03T09:00:00.000Z",
  clinicLocalDateKey: "2099-03-03",
  status: "booked",
  reason: "absence",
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

const renderWithProviders = (ui, path = `/admin/doctors/${DOCTOR_ID}/schedule`) => {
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

const renderPage = () =>
  renderWithProviders(
    <Routes>
      <Route path="/admin/doctors/:id/schedule" element={<AdminDoctorSchedulePage />} />
    </Routes>
  );

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage("en");
  document.documentElement.dir = "ltr";
  doctorMocks.getDoctor.mockResolvedValue({
    status: "success",
    data: { doctor: { _id: DOCTOR_ID, fullName: "Dr Amal" } },
  });
  doctorMocks.getDoctorSchedule.mockResolvedValue({ status: "success", data: { schedule: SCHEDULE } });
  doctorMocks.getDoctorAbsences.mockResolvedValue({ status: "success", data: { absences: [ABSENCE] } });
  clinicMocks.getClinicHours.mockResolvedValue({ status: "success", data: { hours: HOURS } });
});

describe("T31 doctor schedule: weekly intervals", () => {
  it("shows the doctor, each weekday's intervals and the clinic hours", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Schedule: Dr Amal" })).toBeInTheDocument();
    const monday = await screen.findByTestId("weekday-1");
    expect(within(monday).getByLabelText("Monday interval 1 start")).toHaveValue("08:00");
    expect(within(monday).getByLabelText("Monday interval 2 end")).toHaveValue("16:00");
    expect(within(monday).getByText("Clinic: 08:00–16:00")).toBeInTheDocument();
    expect(within(screen.getByTestId("weekday-0")).getByText("Clinic closed")).toBeInTheDocument();
    expect(within(screen.getByTestId("weekday-2")).getByText("Not working")).toBeInTheDocument();
    expect(doctorMocks.getDoctorSchedule).toHaveBeenCalledWith(DOCTOR_ID);
  });

  it("adds and removes intervals, then saves and lists the conflicts", async () => {
    doctorMocks.updateDoctorSchedule.mockResolvedValue({
      status: "success",
      data: {
        schedule: { weeklySchedule: [{ weekday: 2, start: "08:00", end: "16:00" }], slotDurationMinutes: null },
        conflicts: [{ ...CONFLICT, reason: "outside_schedule" }],
      },
    });
    renderPage();
    await screen.findByTestId("weekday-1");
    fireEvent.click(screen.getByRole("button", { name: "Remove interval 2 on Monday" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove interval 1 on Monday" }));
    fireEvent.click(screen.getByRole("button", { name: "Add an interval on Tuesday" }));
    expect(screen.getByLabelText("Tuesday interval 1 start")).toHaveValue("08:00");
    expect(screen.getByLabelText("Tuesday interval 1 end")).toHaveValue("16:00");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(doctorMocks.updateDoctorSchedule).toHaveBeenCalledTimes(1));
    expect(doctorMocks.updateDoctorSchedule.mock.calls[0][1]).toEqual({
      weeklySchedule: [{ weekday: 2, start: "08:00", end: "16:00" }],
      slotDurationMinutes: null,
    });
    const list = await screen.findByTestId("schedule-conflicts");
    expect(within(list).getByText("Appointments in conflict (1)")).toBeInTheDocument();
    expect(within(list).getByText("Outside the doctor's schedule")).toBeInTheDocument();
  });

  it("refuses overlapping intervals without calling the API", async () => {
    renderPage();
    await screen.findByTestId("weekday-1");
    fireEvent.change(screen.getByLabelText("Monday interval 2 start"), { target: { value: "11:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await within(screen.getByTestId("weekday-1")).findByText(en.errors.scheduleOverlap)
    ).toBeInTheDocument();
    expect(doctorMocks.updateDoctorSchedule).not.toHaveBeenCalled();
  });

  it("refuses a start after the end without calling the API", async () => {
    renderPage();
    await screen.findByTestId("weekday-1");
    fireEvent.change(screen.getByLabelText("Monday interval 1 start"), { target: { value: "13:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("The start time must be before the end time.")
    ).toBeInTheDocument();
    expect(doctorMocks.updateDoctorSchedule).not.toHaveBeenCalled();
  });

  it("marks the day the backend puts outside the clinic hours", async () => {
    doctorMocks.updateDoctorSchedule.mockRejectedValue(
      httpError(400, {
        title: "Interval outside clinic hours",
        code: "SCHEDULE_OUTSIDE_CLINIC_HOURS",
        intervals: [{ weekday: 1, start: "08:00", end: "12:00" }],
      })
    );
    renderPage();
    await screen.findByTestId("weekday-1");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await within(screen.getByTestId("weekday-1")).findByText(en.errors.scheduleOutsideClinicHours)
    ).toBeInTheDocument();
  });

  it("sends the slot-duration override and the clinic default as null", async () => {
    doctorMocks.getDoctorSchedule.mockResolvedValue({
      status: "success",
      data: { schedule: { ...SCHEDULE, slotDurationMinutes: 20 } },
    });
    doctorMocks.updateDoctorSchedule.mockResolvedValue({
      status: "success",
      data: { schedule: { ...SCHEDULE, slotDurationMinutes: 20 }, conflicts: [] },
    });
    renderPage();
    await screen.findByTestId("weekday-1");
    expect(screen.getByRole("combobox", { name: "Slot duration" })).toHaveTextContent("20 min");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(doctorMocks.updateDoctorSchedule).toHaveBeenCalledTimes(1));
    expect(doctorMocks.updateDoctorSchedule.mock.calls[0][1].slotDurationMinutes).toBe(20);
    expect(await screen.findByText(/No booked appointment conflicts/)).toBeInTheDocument();
  });
});

describe("T31 doctor schedule: absences", () => {
  it("lists current and upcoming absences", async () => {
    renderPage();
    const list = await screen.findByTestId("absence-list");
    expect(within(list).getByText(/Leave/)).toBeInTheDocument();
    expect(doctorMocks.getDoctorAbsences).toHaveBeenCalledWith(DOCTOR_ID, { from: TODAY, to: undefined });
  });

  it("adds an absence and shows the conflicts", async () => {
    doctorMocks.createDoctorAbsence.mockResolvedValue({
      status: "success",
      data: { absence: ABSENCE, conflicts: [CONFLICT] },
    });
    renderPage();
    await screen.findByTestId("absence-list");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2099-03-02" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2099-03-06" } });
    fireEvent.change(screen.getByLabelText("Reason (optional)"), { target: { value: " Leave " } });
    fireEvent.click(screen.getByRole("button", { name: "Add absence" }));

    await waitFor(() => expect(doctorMocks.createDoctorAbsence).toHaveBeenCalledTimes(1));
    expect(doctorMocks.createDoctorAbsence.mock.calls[0][1]).toEqual({
      startDate: "2099-03-02",
      endDate: "2099-03-06",
      reason: "Leave",
    });
    const conflicts = await screen.findByTestId("schedule-conflicts");
    expect(within(conflicts).getByText("Doctor absent")).toBeInTheDocument();
  });

  it("refuses an end date before the start date without calling the API", async () => {
    renderPage();
    await screen.findByTestId("absence-list");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2099-03-06" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2099-03-02" } });
    fireEvent.click(screen.getByRole("button", { name: "Add absence" }));
    expect(
      await screen.findByText("The end date must be on or after the start date.")
    ).toBeInTheDocument();
    expect(doctorMocks.createDoctorAbsence).not.toHaveBeenCalled();
  });

  it("removes an absence", async () => {
    doctorMocks.deleteDoctorAbsence.mockResolvedValue({ status: "success", data: { conflicts: [] } });
    renderPage();
    await screen.findByTestId("absence-list");
    fireEvent.click(screen.getByRole("button", { name: /Remove the absence/ }));
    await waitFor(() => expect(doctorMocks.deleteDoctorAbsence).toHaveBeenCalledTimes(1));
    expect(doctorMocks.deleteDoctorAbsence.mock.calls[0][1]).toBe("ab1");
    expect(await screen.findByText(/No booked appointment conflicts/)).toBeInTheDocument();
  });
});

describe("T31 doctor schedule: link and Arabic", () => {
  it("links each doctor to their schedule page", () => {
    renderWithProviders(
      <DoctorTable
        doctors={[{ _id: DOCTOR_ID, fullName: "Dr Amal", status: "active" }]}
        onEdit={() => {}}
        onDelete={() => {}}
        onSuspend={() => {}}
        onReactivate={() => {}}
      />,
      "/admin/doctors"
    );
    expect(screen.getByRole("link", { name: "Schedule" })).toHaveAttribute(
      "href",
      `/admin/doctors/${DOCTOR_ID}/schedule`
    );
  });

  it("renders the page in Arabic", async () => {
    await i18n.changeLanguage("ar");
    renderPage();
    expect(await screen.findByText(ar.doctorSchedule.weeklyTitle)).toBeInTheDocument();
    expect(screen.getByText(ar.doctorSchedule.absencesTitle)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ar.doctorSchedule.addAbsence })).toBeInTheDocument();
    expect(within(screen.getByTestId("weekday-1")).getByText("الاثنين")).toBeInTheDocument();
  });
});
