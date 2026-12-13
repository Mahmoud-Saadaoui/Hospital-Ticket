import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const SLOT = "2099-01-02T08:00:00.000Z";

const mocks = vi.hoisted(() => ({
  searchFor: vi.fn(),
  searchResults: [],
  check: vi.fn(),
  create: vi.fn(),
  createState: { isSuccess: false, error: null },
  refresh: vi.fn(),
}));

vi.mock("../hooks/useWalkIn", () => ({
  MIN_SEARCH_LENGTH: 2,
  usePatientProfileSearch: (q) => {
    mocks.searchFor(q);
    return q
      ? { isSuccess: true, isError: false, data: { data: { profiles: mocks.searchResults } } }
      : { isSuccess: false, isError: false, data: undefined };
  },
  useCheckPatientDuplicates: () => ({ mutateAsync: mocks.check, reset: vi.fn(), isPending: false, error: null }),
  useCreateWalkIn: () => ({
    mutateAsync: mocks.create,
    reset: vi.fn(),
    isPending: false,
    ...mocks.createState,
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
  useDoctorsBySpecialty: () => ({ data: { data: { doctors: [{ id: "d1", fullName: "Dr Amal" }] } } }),
}));

vi.mock("../hooks/useAvailability", async (importOriginal) => {
  const actual = await importOriginal();
  const { getClinicDateKey } = await import("../utils/date");
  return {
    ...actual,
    useAvailability: (doctorId) => ({
      isSuccess: Boolean(doctorId),
      data: doctorId
        ? { data: { days: [{ date: getClinicDateKey(new Date()), slots: [{ start: SLOT, label: "09:00" }] }] } }
        : undefined,
    }),
    useRefreshAvailability: () => mocks.refresh,
  };
});

const { default: WalkInPage } = await import("../pages/WalkInPage");

const renderPage = async (language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter><WalkInPage /></MemoryRouter>
    </I18nextProvider>
  );
};

const karim = { _id: "p1", firstName: "Karim", lastName: "Ben Ali", phone: "********456", hasAccount: false };

const fillBooking = () => {
  fireEvent.change(screen.getByLabelText(en.walkIn.doctor), { target: { value: "d1" } });
  const days = within(screen.getByRole("group", { name: en.appointment.date })).getAllByRole("button");
  fireEvent.click(days.find((day) => !day.disabled));
  fireEvent.click(within(screen.getByRole("group", { name: en.appointment.time })).getByRole("button", { name: "09:00" }));
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.searchResults = [];
  mocks.createState = { isSuccess: false, error: null };
  mocks.create.mockResolvedValue({ data: {} });
});

describe("T10 walk-in page", () => {
  it("searches, selects an existing patient and books with patientProfileId", async () => {
    mocks.searchResults = [karim];
    await renderPage();
    fireEvent.change(screen.getByLabelText(en.walkIn.searchLabel), { target: { value: " karim " } });
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.search }));
    expect(mocks.searchFor).toHaveBeenLastCalledWith("karim");

    const results = screen.getByRole("list", { name: en.walkIn.results });
    expect(within(results).getByText("Karim Ben Ali")).toBeInTheDocument();
    expect(within(results).getByText("********456")).toBeInTheDocument();
    fireEvent.click(within(results).getByRole("button", { name: en.walkIn.select }));

    fillBooking();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.bookExisting }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.check).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledWith({
      patientProfileId: "p1",
      doctorId: "d1",
      appointmentDate: SLOT,
    });
  });

  it("shows a no-result message", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(en.walkIn.searchLabel), { target: { value: "zz" } });
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.search }));
    expect(screen.getByText(en.walkIn.noResults)).toBeInTheDocument();
  });

  it("checks duplicates before creating and asks for confirmation", async () => {
    mocks.check.mockResolvedValue({ data: { possibleDuplicates: [karim] } });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.newPatient }));
    fireEvent.change(screen.getByLabelText(en.walkIn.firstName), { target: { value: "Karim" } });
    fireEvent.change(screen.getByLabelText(en.walkIn.phone), { target: { value: "22123456" } });
    fillBooking();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.book }));

    await screen.findByText(en.walkIn.duplicateWarning);
    expect(mocks.create).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: en.walkIn.createAnyway }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.check).toHaveBeenCalledTimes(1);
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ firstName: "Karim", phone: "22123456", doctorId: "d1" });
    expect(mocks.create.mock.calls[0][0].patientProfileId).toBeUndefined();
  });

  it("can switch to the existing duplicate instead of creating", async () => {
    mocks.check.mockResolvedValue({ data: { possibleDuplicates: [karim] } });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.newPatient }));
    fireEvent.change(screen.getByLabelText(en.walkIn.firstName), { target: { value: "Karim" } });
    fillBooking();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.book }));
    fireEvent.click(await screen.findByRole("button", { name: en.walkIn.useExisting }));

    fireEvent.click(screen.getByRole("button", { name: en.walkIn.bookExisting }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ patientProfileId: "p1" });
  });

  it("creates directly when no duplicate is found", async () => {
    mocks.check.mockResolvedValue({ data: { possibleDuplicates: [] } });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.newPatient }));
    fireEvent.change(screen.getByLabelText(en.walkIn.firstName), { target: { value: "Leila" } });
    fillBooking();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.book }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
  });

  it("only offers slots once a doctor is chosen and refreshes them when the slot is taken", async () => {
    mocks.searchResults = [karim];
    mocks.create.mockRejectedValue({ response: { status: 409, data: { data: { code: "SLOT_BOOKED" } } } });
    await renderPage();
    fireEvent.change(screen.getByLabelText(en.walkIn.searchLabel), { target: { value: "karim" } });
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.search }));
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.select }));

    expect(screen.getByText(en.availability.chooseDoctorFirst)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: en.walkIn.bookExisting })).toBeDisabled();
    fillBooking();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.bookExisting }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledWith("d1"));
    expect(screen.getByRole("button", { name: "09:00" })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows the past-date error in Arabic", async () => {
    mocks.createState = {
      isSuccess: false,
      error: { response: { status: 400, data: { data: { code: "APPOINTMENT_DATE_IN_PAST" } } } },
    };
    await renderPage("ar");
    expect(screen.getByRole("alert")).toHaveTextContent(ar.errors.appointmentDateInPast);
    expect(screen.getByLabelText(ar.walkIn.searchLabel)).toBeInTheDocument();
  });
});

describe("T56 walk-in email that already has an account", () => {
  it("sends the email to the duplicate check and warns without showing it", async () => {
    const owner = { ...karim, _id: "p9", hasAccount: true };
    mocks.check.mockResolvedValue({ data: { possibleDuplicates: [owner], emailHasAccount: true } });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.newPatient }));
    fireEvent.change(screen.getByLabelText(en.walkIn.firstName), { target: { value: "Someone" } });
    fireEvent.change(screen.getByLabelText(en.walkIn.email), { target: { value: "karim@example.com" } });
    fillBooking();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.book }));

    await screen.findByText(en.walkIn.emailHasAccount);
    expect(mocks.check.mock.calls[0][0]).toMatchObject({ email: "karim@example.com" });
    expect(mocks.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.useExisting }));
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.bookExisting }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ patientProfileId: "p9" });
  });
});
