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

const SLOT = "2099-01-02T08:00:00.000Z";

const mocks = vi.hoisted(() => ({
  workspace: vi.fn(),
  create: vi.fn(),
}));

vi.mock("../hooks/useWorkspace", () => ({
  useWorkspace: (params) => mocks.workspace(params),
  useScheduleConflicts: () => ({ data: undefined }),
  useBulkCancel: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));
vi.mock("../hooks/useAuth", () => ({
  default: () => ({ user: { name: "Sami", specialtyIds: ["s1"] }, hasRole: (role) => role === "staff", isStaff: true }),
}));
vi.mock("../hooks/useSpecialties", () => ({
  useSpecialties: () => ({
    data: { data: { specialties: [{ _id: "s1", key: "cardio", name: { en: "Cardiology" } }], config: { specialtyMode: "single", defaultSpecialtyId: "s1" } } },
  }),
}));
vi.mock("../hooks/useDoctors", () => ({
  useDoctorsBySpecialty: () => ({ data: { data: { doctors: [{ id: "d1", fullName: "Dr Amal" }] } } }),
}));
vi.mock("../hooks/useScan", () => ({ useCheckInAppointment: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("../hooks/useAppointments", () => ({
  useCancelAppointment: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("../hooks/usePrint", () => ({ usePrintAppointment: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("../hooks/useTicket", () => ({ useResendTicket: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("../hooks/useWalkIn", () => ({
  MIN_SEARCH_LENGTH: 2,
  usePatientProfileSearch: () => ({ isSuccess: false, isError: false, data: undefined }),
  useCheckPatientDuplicates: () => ({ mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useCreateWalkIn: () => ({ mutateAsync: mocks.create, reset: vi.fn(), isPending: false, error: null }),
}));
vi.mock("../hooks/useAvailability", async (importOriginal) => {
  const actual = await importOriginal();
  const { getClinicDateKey: dateKey } = await import("../utils/date");
  return {
    ...actual,
    useAvailability: (doctorId) => ({
      isSuccess: Boolean(doctorId),
      data: doctorId
        ? { data: { days: [{ date: dateKey(new Date()), slots: [{ start: SLOT, label: "09:00" }] }] } }
        : undefined,
    }),
    useRefreshAvailability: () => vi.fn(),
  };
});

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { default: StaffDashboardPage } = await import("../pages/StaffDashboardPage");

const rows = [
  {
    _id: "a1",
    appointmentDate: new Date().toISOString(),
    status: "booked",
    barcodeToken: "TOKEN-1",
    patient: { profileId: "p1", name: "Karim Ben Ali", phone: "*****678" },
    doctor: { _id: "d1", fullName: "Dr Amal" },
  },
];

const renderPage = async (language = "en", initialEntries = ["/staff"]) => {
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
const openMenu = (name) => {
  fireEvent.keyDown(screen.getByRole("button", { name: en.workspace.moreActions.replace("{{name}}", name) }), {
    key: "Enter",
  });
  return screen.findByRole("menu");
};
const fillBooking = () => {
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText(en.walkIn.doctor), { target: { value: "d1" } });
  const days = within(dialog.getByRole("group", { name: en.appointment.date })).getAllByRole("button");
  fireEvent.click(days.find((day) => !day.disabled));
  fireEvent.click(dialog.getByRole("button", { name: "09:00" }));
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.workspace.mockReturnValue({
    isLoading: false,
    isError: false,
    isSuccess: true,
    data: { data: { items: rows, counts: { booked: 1, total: 1 }, pagination: { page: 1, totalPages: 1 } } },
  });
});

describe("T58 walk-in panel on the dashboard", () => {
  it("opens over the day list and closes with Escape", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.open }));
    const dialog = screen.getByRole("dialog", { name: en.walkIn.title });
    expect(within(dialog).getByLabelText(en.walkIn.patient)).toBeInTheDocument();
    expect(screen.getByText("Karim Ben Ali")).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens from the old /staff/walk-ins address (?walkIn=1)", async () => {
    await renderPage("en", ["/staff?walkIn=1"]);
    expect(screen.getByRole("dialog", { name: en.walkIn.title })).toBeInTheDocument();
  });

  it("offers \"New appointment\" on search results only, with the profile chosen", async () => {
    await renderPage();
    let menu = await openMenu("Karim Ben Ali");
    expect(within(menu).queryByRole("menuitem", { name: en.workspace.newAppointment })).toBeNull();
    fireEvent.keyDown(menu, { key: "Escape" });

    fireEvent.change(screen.getByRole("searchbox", { name: en.workspace.search }), { target: { value: "Karim" } });
    await waitFor(() => expect(lastParams()).toMatchObject({ q: "Karim" }));
    menu = await openMenu("Karim Ben Ali");
    fireEvent.click(within(menu).getByRole("menuitem", { name: en.workspace.newAppointment }));

    const dialog = await screen.findByRole("dialog", { name: en.walkIn.title });
    expect(within(dialog).getByRole("button", { name: "Remove Karim Ben Ali" })).toBeInTheDocument();
  });

  it("closes after booking, shows the booked day and highlights the new row", async () => {
    mocks.create.mockResolvedValue({
      data: { appointment: { _id: "a1", appointmentDateUtc: rows[0].appointmentDate } },
    });
    await renderPage();
    fireEvent.change(screen.getByRole("searchbox", { name: en.workspace.search }), { target: { value: "Karim" } });
    await waitFor(() => expect(lastParams()).toMatchObject({ q: "Karim" }));
    fireEvent.click(within(await openMenu("Karim Ben Ali")).getByRole("menuitem", { name: en.workspace.newAppointment }));
    fillBooking();
    fireEvent.click(screen.getByRole("button", { name: /^Book\b/ }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.create).toHaveBeenCalledWith({ patientProfileId: "p1", doctorId: "d1", appointmentDate: SLOT });
    expect(lastParams()).toMatchObject({ q: "", date: getClinicDateKey(new Date()) });
    expect(screen.getByText(en.walkIn.success)).toBeInTheDocument();
    expect(screen.getByText("Karim Ben Ali").closest("tr")).toHaveClass("workspace-row--new");
  });

  it("reads in Arabic", async () => {
    await renderPage("ar", ["/staff?walkIn=1"]);
    const dialog = screen.getByRole("dialog", { name: ar.walkIn.title });
    expect(within(dialog).getByLabelText(ar.walkIn.patient)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: ar.common.close })).toBeInTheDocument();
  });
});
