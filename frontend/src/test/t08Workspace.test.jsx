import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import { getClinicDateKey } from "../utils/date";

const mocks = vi.hoisted(() => ({
  workspace: vi.fn(),
  specialties: null,
  checkIn: vi.fn(),
  cancel: vi.fn(),
  print: vi.fn(),
  resend: vi.fn(),
}));

vi.mock("../hooks/useWorkspace", () => ({
  useWorkspace: (params) => mocks.workspace(params),
  // The T41 conflicts panel is covered by t41ScheduleConflicts.test.jsx.
  useScheduleConflicts: () => ({ data: undefined }),
  useBulkCancel: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));
vi.mock("../hooks/useAuth", () => ({
  default: () => ({ user: { name: "Sami", specialtyIds: ["s1"] }, hasRole: (role) => role === "staff", isStaff: true }),
}));
vi.mock("../hooks/useSpecialties", () => ({ useSpecialties: () => mocks.specialties }));
vi.mock("../hooks/useDoctors", () => ({
  useDoctorsBySpecialty: (id) => ({
    data: id ? { data: { doctors: [{ id: "d1", fullName: "Dr Amal" }] } } : undefined,
  }),
}));
vi.mock("../hooks/useScan", () => ({
  useCheckInAppointment: () => ({ mutateAsync: mocks.checkIn }),
}));
vi.mock("../hooks/useAppointments", () => ({
  useCancelAppointment: () => ({ mutateAsync: mocks.cancel, isPending: false }),
}));
vi.mock("../hooks/usePrint", () => ({ usePrintAppointment: () => ({ mutateAsync: mocks.print }) }));
vi.mock("../hooks/useTicket", () => ({ useResendTicket: () => ({ mutateAsync: mocks.resend }) }));

// Radix menus measure their trigger; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { default: StaffDashboardPage } = await import("../pages/StaffDashboardPage");

const specialty = { _id: "s1", key: "cardio", name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" } };
const specialtiesWith = (mode) => ({
  data: {
    data: {
      specialties: [specialty, { _id: "s2", key: "derma", name: { en: "Dermatology" } }],
      config: { specialtyMode: mode, defaultSpecialtyId: "s1" },
    },
  },
});

const todayAt = () => new Date().toISOString();
const rows = [
  {
    _id: "a1",
    appointmentDate: todayAt(),
    status: "booked",
    barcodeToken: "TOKEN-1",
    patient: { name: "Karim Ben Ali", phone: "*****678" },
    doctor: { _id: "d1", fullName: "Dr Amal" },
    specialty,
  },
  {
    _id: "a2",
    appointmentDate: "2099-01-02T08:00:00.000Z",
    status: "booked",
    barcodeToken: "TOKEN-2",
    patient: { name: "Leila Trabelsi", phone: null },
    doctor: { _id: "d1", fullName: "Dr Amal" },
    specialty,
  },
  {
    _id: "a3",
    appointmentDate: todayAt(),
    status: "cancelled",
    barcodeToken: "TOKEN-3",
    patient: { name: "Nour Haddad" },
    doctor: { _id: "d1", fullName: "Dr Amal" },
    specialty,
  },
];
const counts = { booked: 2, checked_in: 0, completed: 0, cancelled: 1, no_show: 0, total: 3 };

const renderPage = async (language = "en", initialEntries = ["/"]) => {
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
        <MemoryRouter initialEntries={initialEntries}>
          <StaffDashboardPage />
        </MemoryRouter>
      </Theme>
    </I18nextProvider>
  );
};

const lastParams = () => mocks.workspace.mock.calls.at(-1)[0];
const rowOf = (name) => within(screen.getByRole("table")).getByText(name).closest("tr");
// T57: print, resend and cancel live in the row's "⋯" menu.
const openMenu = async (name) => {
  fireEvent.keyDown(screen.getByRole("button", { name: en.workspace.moreActions.replace("{{name}}", name) }), {
    key: "Enter",
  });
  return screen.findByRole("menu");
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.specialties = specialtiesWith("multi");
  mocks.workspace.mockReturnValue({
    isLoading: false,
    isError: false,
    isSuccess: true,
    data: { data: { items: rows, counts, pagination: { page: 1, limit: 50, total: 3, totalPages: 1 } } },
  });
});

describe("T08 staff dashboard", () => {
  it("defaults to today, shows counts by status, rows and links to scanner and walk-in", async () => {
    await renderPage();
    expect(lastParams()).toMatchObject({ date: getClinicDateKey(new Date()), status: "", page: 1 });
    const tabs = screen.getByRole("group", { name: en.workspace.statusFilter });
    expect(within(tabs).getByRole("button", { name: `${en.workspace.allStatuses} 3` })).toBeInTheDocument();
    expect(within(tabs).getByRole("button", { name: `${en.appointment.status.booked} 2` })).toBeInTheDocument();
    expect(screen.getByText("Karim Ben Ali")).toBeInTheDocument();
    expect(screen.getByText("*****678")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: en.admin.appointmentCode })).toBeNull();
    expect(screen.queryByText("TOKEN-1")).toBeNull();
    expect(screen.queryByRole("button", { name: en.workspace.today })).toBeNull();
    expect(screen.getByRole("link", { name: en.scanner.open })).toHaveAttribute("href", "/staff/scanner");
    expect(screen.getByRole("link", { name: en.walkIn.open })).toHaveAttribute("href", "/staff/walk-ins");
  });

  it("filters by status, specialty, doctor, date and search", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: `${en.appointment.status.cancelled} 1` }));
    expect(lastParams()).toMatchObject({ status: "cancelled" });

    fireEvent.change(screen.getByLabelText(en.workspace.specialty), { target: { value: "s1" } });
    expect(lastParams()).toMatchObject({ specialtyId: "s1", doctorId: "" });
    fireEvent.change(screen.getByLabelText(en.workspace.doctor), { target: { value: "d1" } });
    expect(lastParams()).toMatchObject({ doctorId: "d1" });

    fireEvent.change(screen.getByLabelText(en.workspace.date), { target: { value: "2026-12-01" } });
    expect(lastParams()).toMatchObject({ date: "2026-12-01" });

    fireEvent.click(screen.getByRole("button", { name: en.workspace.nextDay }));
    expect(lastParams()).toMatchObject({ date: "2026-12-02" });
    fireEvent.click(screen.getByRole("button", { name: en.workspace.today }));
    expect(lastParams()).toMatchObject({ date: getClinicDateKey(new Date()) });
  });

  it("searches while typing across all dates, then clears back to the day", async () => {
    await renderPage();
    const field = screen.getByRole("searchbox", { name: en.workspace.search });
    fireEvent.change(field, { target: { value: "K" } });
    fireEvent.change(field, { target: { value: " Karim " } });
    await waitFor(() => expect(lastParams()).toMatchObject({ q: "Karim", date: "", page: 1 }));
    expect(mocks.workspace.mock.calls.some(([params]) => params.q === "K")).toBe(false);
    expect(screen.getByText("Results for “Karim”")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: en.admin.appointmentDateTime })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: en.workspace.clearSearch }));
    expect(lastParams()).toMatchObject({ q: "", date: getClinicDateKey(new Date()) });
    expect(field).toHaveValue("");
  });

  it("searches at once on Enter (barcode scanner) and focuses the field with /", async () => {
    await renderPage();
    const field = screen.getByRole("searchbox", { name: en.workspace.search });
    fireEvent.keyDown(window, { key: "/" });
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "TOKEN-2" } });
    fireEvent.submit(field.closest("form"));
    expect(lastParams()).toMatchObject({ q: "TOKEN-2", date: "" });
  });

  it("draws the now line on today's list only", async () => {
    const { unmount } = await renderPage();
    expect(screen.getByText(/^Now /)).toBeInTheDocument();
    unmount();

    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.workspace.previousDay }));
    expect(screen.queryByText(/^Now /)).toBeNull();
  });

  it("lists only the staff member's specialties and hides the filter in single mode", async () => {
    const { unmount } = await renderPage();
    const select = screen.getByLabelText(en.workspace.specialty);
    expect(within(select).queryByText("Dermatology")).toBeNull();
    expect(within(select).getByText("Cardiology")).toBeInTheDocument();
    unmount();

    mocks.specialties = specialtiesWith("single");
    await renderPage();
    expect(screen.queryByLabelText(en.workspace.specialty)).toBeNull();
    expect(screen.queryByRole("columnheader", { name: en.doctor.specialty })).toBeNull();
    expect(screen.getByLabelText(en.workspace.doctor)).not.toBeDisabled();
  });

  it("offers check-in only for today's booked rows and no actions on cancelled rows", async () => {
    mocks.checkIn.mockResolvedValue({});
    await renderPage();
    const today = rowOf("Karim Ben Ali");
    expect(within(rowOf("Leila Trabelsi")).queryByRole("button", { name: en.workspace.checkIn })).toBeNull();
    const menu = await openMenu("Leila Trabelsi");
    expect(within(menu).getByText("TOKEN-2")).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: en.workspace.resend })).toBeInTheDocument();
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(within(rowOf("Nour Haddad")).queryAllByRole("button")).toHaveLength(0);

    fireEvent.click(within(today).getByRole("button", { name: en.workspace.checkIn }));
    await waitFor(() => expect(mocks.checkIn).toHaveBeenCalledWith({ appointmentId: "a1" }));
    expect(await screen.findByText(en.workspace.checkedIn)).toBeInTheDocument();
  });

  it("cancels with a required reason and shows API errors in the dialog", async () => {
    mocks.cancel.mockRejectedValueOnce({
      response: { status: 409, data: { data: { code: "ALREADY_CANCELLED" } } },
    });
    mocks.cancel.mockResolvedValueOnce({});
    await renderPage();
    fireEvent.click(within(await openMenu("Karim Ben Ali")).getByRole("menuitem", { name: en.workspace.cancel }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: en.workspace.confirmCancel });
    expect(confirm).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText(en.workspace.cancelReason), {
      target: { value: "Doctor absent" },
    });
    fireEvent.click(confirm);
    expect(await within(dialog).findByText(en.errors.alreadyCancelled)).toBeInTheDocument();

    fireEvent.click(confirm);
    await waitFor(() =>
      expect(mocks.cancel).toHaveBeenLastCalledWith({ appointmentId: "a1", reason: "Doctor absent" })
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(en.workspace.cancelled)).toBeInTheDocument();
  });

  it("prints a ticket and resends it by email", async () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    mocks.print.mockResolvedValue({
      data: { print: { patient: { name: "Karim Ben Ali" }, doctor: { name: "Dr Amal" }, barcodeToken: "TOKEN-1" } },
    });
    mocks.resend.mockResolvedValue({});
    await renderPage();
    fireEvent.click(within(await openMenu("Karim Ben Ali")).getByRole("menuitem", { name: en.workspace.print }));
    await waitFor(() => expect(mocks.print).toHaveBeenCalledWith(expect.objectContaining({ appointmentId: "a1" })));
    expect(await screen.findByLabelText(en.scanner.printableTicket)).toBeInTheDocument();
    await waitFor(() => expect(printSpy).toHaveBeenCalled());

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    fireEvent.click(within(await openMenu("Karim Ben Ali")).getByRole("menuitem", { name: en.workspace.resend }));
    await waitFor(() => expect(mocks.resend).toHaveBeenCalledWith("a1"));
    expect(await screen.findByText(en.workspace.resent)).toBeInTheDocument();
    printSpy.mockRestore();
  });

  it("shows the empty state and renders in Arabic", async () => {
    mocks.workspace.mockReturnValue({
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: { data: { items: [], counts: { total: 0 }, pagination: { page: 1, limit: 50, total: 0, totalPages: 0 } } },
    });
    await renderPage("ar");
    expect(screen.getByText(ar.workspace.empty)).toBeInTheDocument();
    expect(screen.getByLabelText(ar.workspace.date)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `${ar.workspace.allStatuses} 0` })).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  // T40: the failed-email list links to "?q=<code>"; the search spans all dates.
  it("prefills the search from ?q= and clears the date", async () => {
    await renderPage("en", ["/staff?q=TOKEN-2"]);
    expect(lastParams()).toMatchObject({ q: "TOKEN-2", date: "" });
    expect(screen.getByRole("searchbox", { name: en.workspace.search })).toHaveValue("TOKEN-2");
  });
});
