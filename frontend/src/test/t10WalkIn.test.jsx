import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Theme } from "@radix-ui/themes";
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
  close: vi.fn(),
  booked: vi.fn(),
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

// Radix measures elements; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { default: WalkInPanel } = await import("../components/walkIn/WalkInPanel");

const renderPanel = async (language = "en", props = {}) => {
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
        <MemoryRouter>
          <WalkInPanel onClose={mocks.close} onBooked={mocks.booked} {...props} />
        </MemoryRouter>
      </Theme>
    </I18nextProvider>
  );
};

const karim = { _id: "p1", firstName: "Karim", lastName: "Ben Ali", phone: "********456", hasAccount: false };

const typePatient = (value) =>
  fireEvent.change(screen.getByLabelText(en.walkIn.patient), { target: { value } });

const fillBooking = () => {
  fireEvent.change(screen.getByLabelText(en.walkIn.doctor), { target: { value: "d1" } });
  const days = within(screen.getByRole("group", { name: en.appointment.date })).getAllByRole("button");
  fireEvent.click(days.find((day) => !day.disabled));
  fireEvent.click(within(screen.getByRole("group", { name: en.appointment.time })).getByRole("button", { name: "09:00" }));
};

const bookButton = () => screen.getByRole("button", { name: /^Book\b/ });
const createButton = () => screen.getByRole("button", { name: /^Create and book/ });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.searchResults = [];
  mocks.createState = { isSuccess: false, error: null };
  mocks.create.mockResolvedValue({ data: { appointment: { _id: "a9" } } });
});

describe("T10/T58 walk-in panel", () => {
  it("searches while typing, chooses an existing patient and books with patientProfileId", async () => {
    mocks.searchResults = [karim];
    await renderPanel();
    expect(screen.getByRole("dialog", { name: en.walkIn.title })).toBeInTheDocument();
    typePatient(" karim ");
    const results = await screen.findByRole("list", { name: en.walkIn.results });
    await within(results).findByText("Karim Ben Ali");
    expect(mocks.searchFor).toHaveBeenLastCalledWith("karim");
    expect(within(results).getByText("********456")).toBeInTheDocument();
    fireEvent.click(within(results).getByRole("button", { name: en.walkIn.select }));

    // The chosen profile is a removable chip.
    expect(screen.getByRole("button", { name: "Remove Karim Ben Ali" })).toBeInTheDocument();
    fillBooking();
    expect(bookButton()).toHaveTextContent(/^Book Karim Ben Ali · \d{2}:\d{2}.* · Dr Amal$/);
    fireEvent.click(bookButton());
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.check).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledWith({
      patientProfileId: "p1",
      doctorId: "d1",
      appointmentDate: SLOT,
    });
    expect(mocks.booked).toHaveBeenCalledWith({ _id: "a9" });
  });

  it("does not search below two characters and removes the chip back to the field", async () => {
    await renderPanel("en", { initialProfile: { _id: "p1", name: "Karim Ben Ali", phone: "***456" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove Karim Ben Ali" }));
    typePatient("k");
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(mocks.searchFor).not.toHaveBeenCalledWith("k");
  });

  it("shows a no-result message and prefills a new patient from text or digits", async () => {
    await renderPanel();
    typePatient("Leila");
    expect(await screen.findByText(en.walkIn.noResults)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New patient « Leila »" }));
    expect(screen.getByLabelText(en.walkIn.firstName)).toHaveValue("Leila");
    expect(screen.getByLabelText(en.walkIn.phone)).toHaveValue("");

    fireEvent.click(screen.getByRole("button", { name: en.walkIn.backToSearch }));
    typePatient("22 123 456");
    fireEvent.click(screen.getByRole("button", { name: "New patient « 22 123 456 »" }));
    expect(screen.getByLabelText(en.walkIn.phone)).toHaveValue("22 123 456");
    expect(screen.getByLabelText(en.walkIn.firstName)).toHaveValue("");
    expect(screen.getByText(`(${en.walkIn.optional})`)).toBeInTheDocument();
  });

  it("checks duplicates before creating and asks for confirmation", async () => {
    mocks.check.mockResolvedValue({ data: { possibleDuplicates: [karim] } });
    await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.newPatient }));
    fireEvent.change(screen.getByLabelText(en.walkIn.firstName), { target: { value: "Karim" } });
    fireEvent.change(screen.getByLabelText(en.walkIn.phone), { target: { value: "22123456" } });
    fillBooking();
    fireEvent.click(createButton());

    await screen.findByText(en.walkIn.duplicateWarning);
    expect(mocks.create).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^Create anyway/ }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.check).toHaveBeenCalledTimes(1);
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ firstName: "Karim", phone: "22123456", doctorId: "d1" });
    expect(mocks.create.mock.calls[0][0].patientProfileId).toBeUndefined();
  });

  it("can switch to the existing duplicate instead of creating", async () => {
    mocks.check.mockResolvedValue({ data: { possibleDuplicates: [karim] } });
    await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.newPatient }));
    fireEvent.change(screen.getByLabelText(en.walkIn.firstName), { target: { value: "Karim" } });
    fillBooking();
    fireEvent.click(createButton());
    fireEvent.click(await screen.findByRole("button", { name: en.walkIn.useExisting }));

    fireEvent.click(bookButton());
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ patientProfileId: "p1" });
  });

  it("creates directly when no duplicate is found", async () => {
    mocks.check.mockResolvedValue({ data: { possibleDuplicates: [] } });
    await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.newPatient }));
    fireEvent.change(screen.getByLabelText(en.walkIn.firstName), { target: { value: "Leila" } });
    fillBooking();
    fireEvent.click(createButton());
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
  });

  it("only offers slots once a doctor is chosen and refreshes them when the slot is taken", async () => {
    mocks.create.mockRejectedValue({ response: { status: 409, data: { data: { code: "SLOT_BOOKED" } } } });
    await renderPanel("en", { initialProfile: karim });

    expect(screen.getByText(en.availability.chooseDoctorFirst)).toBeInTheDocument();
    expect(bookButton()).toBeDisabled();
    fillBooking();
    fireEvent.click(bookButton());
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledWith("d1"));
    expect(screen.getByRole("button", { name: "09:00" })).toHaveAttribute("aria-pressed", "false");
    expect(mocks.booked).not.toHaveBeenCalled();
  });

  it("closes with the close button", async () => {
    await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: en.common.close }));
    expect(mocks.close).toHaveBeenCalled();
  });

  it("shows the past-date error in Arabic", async () => {
    mocks.createState = {
      isSuccess: false,
      error: { response: { status: 400, data: { data: { code: "APPOINTMENT_DATE_IN_PAST" } } } },
    };
    await renderPanel("ar");
    expect(screen.getByRole("dialog", { name: ar.walkIn.title })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(ar.errors.appointmentDateInPast);
    expect(screen.getByLabelText(ar.walkIn.patient)).toBeInTheDocument();
  });
});

describe("T56 walk-in email that already has an account", () => {
  it("sends the email to the duplicate check and warns without showing it", async () => {
    const owner = { ...karim, _id: "p9", hasAccount: true };
    mocks.check.mockResolvedValue({ data: { possibleDuplicates: [owner], emailHasAccount: true } });
    await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.newPatient }));
    fireEvent.change(screen.getByLabelText(en.walkIn.firstName), { target: { value: "Someone" } });
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "karim@example.com" } });
    fillBooking();
    fireEvent.click(createButton());

    await screen.findByText(en.walkIn.emailHasAccount);
    expect(mocks.check.mock.calls[0][0]).toMatchObject({ email: "karim@example.com" });
    expect(mocks.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: en.walkIn.useExisting }));
    fireEvent.click(bookButton());
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ patientProfileId: "p9" });
  });
});
