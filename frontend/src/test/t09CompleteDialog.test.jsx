import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({
  complete: vi.fn(),
  print: vi.fn(),
  resend: vi.fn(),
  resolve: vi.fn(),
  completeState: { isError: false, error: null },
  doctorsFor: vi.fn(),
  availabilityFor: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("../hooks/useWorkspace", () => ({
  useScheduleConflicts: () => ({ data: undefined }),
  useBulkCancel: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useWorkspace: () => ({
    isLoading: false,
    isError: false,
    isSuccess: true,
    data: {
      data: {
        items: [
          {
            _id: "a1",
            appointmentDate: new Date().toISOString(),
            status: "checked_in",
            barcodeToken: "TOKEN-1",
            patient: { name: "Karim Ben Ali" },
            doctor: { _id: "d1", fullName: "Dr Amal" },
            specialty: { _id: "s1", key: "cardio", name: { en: "Cardiology" } },
          },
          {
            _id: "a2",
            appointmentDate: new Date().toISOString(),
            status: "booked",
            barcodeToken: "TOKEN-2",
            patient: { name: "Leila Trabelsi" },
            doctor: { _id: "d1", fullName: "Dr Amal" },
            specialty: { _id: "s1", key: "cardio", name: { en: "Cardiology" } },
          },
        ],
        counts: {},
        pagination: { page: 1, totalPages: 1 },
      },
    },
  }),
}));
vi.mock("../hooks/useAuth", () => ({
  default: () => ({ user: { name: "Sami", specialtyIds: ["s1"] }, hasRole: (role) => role === "staff", isStaff: true }),
}));
vi.mock("../hooks/useSpecialties", () => ({
  useSpecialties: () => ({
    data: { data: { specialties: [{ _id: "s1", key: "cardio", name: { en: "Cardiology" } }], config: { specialtyMode: "multi" } } },
  }),
}));
vi.mock("../hooks/useDoctors", () => ({
  useDoctorsBySpecialty: (id) => {
    mocks.doctorsFor(id);
    return {
      data: id
        ? { data: { doctors: [{ id: "d1", fullName: "Dr Amal" }, { id: "d2", fullName: "Dr Sami" }] } }
        : undefined,
    };
  },
}));
vi.mock("../hooks/useScan", () => ({
  useCheckInAppointment: () => ({ mutateAsync: vi.fn(), reset: vi.fn() }),
  useResolveScan: () => ({ mutateAsync: mocks.resolve, reset: vi.fn(), error: null }),
}));
vi.mock("../hooks/useAppointments", () => ({
  useCancelAppointment: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCompleteAppointment: () => ({
    mutateAsync: mocks.complete,
    reset: vi.fn(),
    isPending: false,
    ...mocks.completeState,
  }),
}));
vi.mock("../hooks/useAvailability", async (importOriginal) => {
  const actual = await importOriginal();
  const { addDaysToDateKey, getClinicDateKey } = await import("../utils/date");
  return {
    ...actual,
    useAvailability: (doctorId, range) => {
      const today = getClinicDateKey(new Date());
      mocks.availabilityFor(doctorId, range);
      return {
        isSuccess: true,
        data: {
          data: {
            days: [
              { date: addDaysToDateKey(today, -1), slots: [] },
              { date: today, slots: [{ start: "2099-01-02T07:00:00.000Z", label: "08:00" }] },
            ],
          },
        },
      };
    },
    useRefreshAvailability: () => mocks.refresh,
  };
});
vi.mock("../hooks/usePrint", () => ({ usePrintAppointment: () => ({ mutateAsync: mocks.print }) }));
vi.mock("../hooks/useTicket", () => ({ useResendTicket: () => ({ mutateAsync: mocks.resend }) }));

// Radix menus measure their trigger; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { default: StaffDashboardPage } = await import("../pages/StaffDashboardPage");
const { default: StaffScannerPage } = await import("../pages/StaffScannerPage");

const renderWith = async (ui, language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <Theme>
        <MemoryRouter>{ui}</MemoryRouter>
      </Theme>
    </I18nextProvider>
  );
};

const rowOf = (name) => within(screen.getByRole("table")).getByText(name).closest("tr");
// Clicks the only day with free slots in the dialog's calendar.
const pickFreeDay = (dialog) => {
  const days = within(within(dialog).getByRole("group", { name: en.appointment.date })).getAllByRole("button");
  const free = days.filter((day) => !day.disabled);
  expect(free).toHaveLength(1);
  fireEvent.click(free[0]);
};

const openDialog = async () => {
  await renderWith(<StaffDashboardPage />);
  fireEvent.click(within(rowOf("Karim Ben Ali")).getByRole("button", { name: en.workspace.complete }));
  return screen.getByRole("dialog");
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.completeState = { isError: false, error: null };
  vi.spyOn(window, "print").mockImplementation(() => {});
});

describe("T09 complete and follow-up dialog", () => {
  it("offers Complete only on checked-in rows", async () => {
    await renderWith(<StaffDashboardPage />);
    expect(within(rowOf("Karim Ben Ali")).getByRole("button", { name: en.workspace.complete })).toBeInTheDocument();
    expect(within(rowOf("Leila Trabelsi")).queryByRole("button", { name: en.workspace.complete })).toBeNull();
  });

  it("completes without a follow-up and closes", async () => {
    mocks.complete.mockResolvedValue({ data: { appointment: { id: "a1", status: "completed" }, followUp: null } });
    const dialog = await openDialog();
    expect(within(dialog).getByText("Karim Ben Ali")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: en.complete.submit }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.complete).toHaveBeenCalledWith({ appointmentId: "a1", followUp: null });
    expect(screen.getByText(en.workspace.completed)).toBeInTheDocument();
  });

  it("books a follow-up with a doctor in scope and a slot, then prints and resends its ticket", async () => {
    mocks.complete.mockResolvedValue({
      data: {
        appointment: { id: "a1", status: "completed" },
        followUp: { id: "f1", status: "booked", doctorId: "d2", appointmentDate: "2099-01-02T08:00:00.000Z" },
      },
    });
    mocks.print.mockResolvedValue({ data: { print: { barcodeToken: "TOKEN-F1", patient: { name: "Karim" } } } });
    mocks.resend.mockResolvedValue({});
    const dialog = await openDialog();

    fireEvent.click(within(dialog).getByLabelText(en.complete.bookFollowUp));
    const submit = within(dialog).getByRole("button", { name: en.complete.submit });
    expect(mocks.doctorsFor).toHaveBeenCalledWith("s1");
    const doctor = within(dialog).getByLabelText(en.workspace.doctor);
    expect(doctor).toHaveValue("d1");
    fireEvent.change(doctor, { target: { value: "d2" } });
    expect(mocks.availabilityFor).toHaveBeenLastCalledWith("d2", expect.objectContaining({ from: expect.any(String) }));
    expect(submit).toBeDisabled();
    pickFreeDay(dialog);
    const slots = within(within(dialog).getByRole("group", { name: en.appointment.time })).getAllByRole("button");
    fireEvent.click(slots[0]);
    fireEvent.click(submit);

    await screen.findByText(en.complete.followUpBookedTitle);
    const [payload] = mocks.complete.mock.calls[0];
    expect(payload.appointmentId).toBe("a1");
    expect(payload.followUp.doctorId).toBe("d2");
    expect(payload.followUp.date).toBe("2099-01-02T07:00:00.000Z");
    expect(within(screen.getByRole("dialog")).getByText("Dr Sami")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: en.workspace.print }));
    await waitFor(() => expect(mocks.print).toHaveBeenCalledWith({ appointmentId: "f1", reason: "Follow-up print" }));
    fireEvent.click(screen.getByRole("button", { name: en.workspace.resend }));
    await waitFor(() => expect(mocks.resend).toHaveBeenCalledWith("f1"));
    expect(await screen.findByText(en.workspace.resent)).toBeInTheDocument();
  });

  it("clears the slot and refreshes availability when the follow-up slot was just taken", async () => {
    const taken = { response: { status: 409, data: { status: "fail", data: { code: "FOLLOW_UP_SLOT_BOOKED" } } } };
    mocks.complete.mockRejectedValue(taken);
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByLabelText(en.complete.bookFollowUp));
    pickFreeDay(dialog);
    const slot = within(within(dialog).getByRole("group", { name: en.appointment.time })).getByRole("button");
    fireEvent.click(slot);
    expect(slot).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(dialog).getByRole("button", { name: en.complete.submit }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledWith("d1"));
    expect(slot).toHaveAttribute("aria-pressed", "false");
    expect(within(dialog).getByRole("button", { name: en.complete.submit })).toBeDisabled();
  });

  it("shows a translated error when the follow-up slot is taken", async () => {
    mocks.completeState = {
      isError: true,
      error: { response: { data: { status: "fail", data: { code: "FOLLOW_UP_SLOT_BOOKED", title: "raw" } } } },
    };
    const dialog = await openDialog();
    expect(within(dialog).getByRole("alert")).toHaveTextContent(en.errors.followUpSlotBooked);
    expect(within(dialog).queryByText("raw")).toBeNull();
  });

  it("renders in Arabic", async () => {
    await renderWith(<StaffDashboardPage />, "ar");
    fireEvent.click(within(rowOf("Karim Ben Ali")).getByRole("button", { name: ar.workspace.complete }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(ar.complete.title)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(ar.complete.bookFollowUp)).toBeInTheDocument();
  });

  it("opens the dialog from a checked-in scan result", async () => {
    mocks.resolve.mockResolvedValue({
      data: {
        appointment: {
          appointmentId: "a1",
          status: "checked_in",
          appointmentDate: new Date().toISOString(),
          patient: { name: "Karim Ben Ali", phone: "*****678" },
          doctor: { id: "d1", name: "Dr Amal", specialty: "s1" },
        },
      },
    });
    mocks.complete.mockResolvedValue({ data: { appointment: { id: "a1", status: "completed" }, followUp: null } });
    await renderWith(<StaffScannerPage />);
    fireEvent.change(screen.getByLabelText(en.scanner.barcode), { target: { value: "TOKEN-1" } });
    fireEvent.click(screen.getByRole("button", { name: en.scanner.resolve }));
    fireEvent.click(await screen.findByRole("button", { name: en.scanner.complete }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: en.complete.submit }));
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith({ appointmentId: "a1", followUp: null }));
    await waitFor(() => expect(screen.queryByRole("button", { name: en.scanner.complete })).toBeNull());
    expect(screen.getByText(en.appointment.status.completed)).toBeInTheDocument();
  });
});
