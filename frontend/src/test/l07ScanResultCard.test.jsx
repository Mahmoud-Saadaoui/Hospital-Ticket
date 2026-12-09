import i18next from "i18next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import { clinicLocalToUtc, formatDate, formatDateTime, getClinicDateKey } from "../utils/date";

const mocks = vi.hoisted(() => ({ resolve: null, checkIn: null, resolveError: null }));

vi.mock("../hooks/useScan", () => ({
  useResolveScan: () => ({
    mutateAsync: mocks.resolve,
    isPending: false,
    error: mocks.resolveError,
    reset: vi.fn(),
  }),
  useCheckInAppointment: () => ({
    mutateAsync: mocks.checkIn,
    isPending: false,
    error: null,
    reset: vi.fn(),
  }),
}));
vi.mock("../hooks/usePrint", () => ({
  usePrintAppointment: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("../hooks/useSpecialties", () => ({
  useSpecialties: () => ({
    data: {
      data: {
        specialties: [
          { _id: "spec-1", name: { en: "Cardiology", fr: "Cardiologie", ar: "أمراض القلب" } },
        ],
      },
    },
  }),
}));

const { default: StaffScannerPage } = await import("../pages/StaffScannerPage");

const resources = { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } };

const renderPage = async (language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({ lng: language, fallbackLng: "en", resources, interpolation: { escapeValue: false } });
  return render(
    <I18nextProvider i18n={i18n}>
      <StaffScannerPage />
    </I18nextProvider>
  );
};

const todayAt10 = () => clinicLocalToUtc(getClinicDateKey(new Date()), 10, 0).toISOString();
const futureDate = () => {
  const key = getClinicDateKey(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000));
  return clinicLocalToUtc(key, 9, 30).toISOString();
};

const appointment = (overrides = {}) => ({
  appointmentId: "a1",
  status: "booked",
  appointmentDate: todayAt10(),
  patient: { name: "Sami Ben Ali", phone: "***789" },
  doctor: { id: "d1", name: "Dr Amal", specialty: "spec-1" },
  ...overrides,
});

const scan = (code) => {
  const input = screen.getByLabelText(en.scanner.barcode);
  fireEvent.change(input, { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: en.scanner.resolve }));
  return input;
};

beforeEach(() => {
  mocks.resolveError = null;
  mocks.checkIn = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("L07 scan result card", () => {
  it("shows date and time, specialty, masked phone and a colored status badge", async () => {
    const value = appointment();
    mocks.resolve = vi.fn().mockResolvedValue({ data: { appointment: value } });
    await renderPage();
    scan("TOKEN-1");

    expect(await screen.findByText("Sami Ben Ali")).toBeInTheDocument();
    expect(screen.getByText(formatDateTime(value.appointmentDate, "en"))).toBeInTheDocument();
    expect(screen.getByText("Cardiology")).toBeInTheDocument();
    expect(screen.getByText("***789")).toBeInTheDocument();
    expect(screen.getByText("Dr Amal")).toBeInTheDocument();
    const badge = screen.getByText(en.appointment.status.booked);
    expect(badge).toHaveAttribute("data-accent-color", "blue");
    expect(screen.getByRole("button", { name: en.scanner.checkIn })).toBeInTheDocument();
  });

  it("clears and refocuses the input after a successful scan, and checks in with the scanned code", async () => {
    mocks.resolve = vi.fn().mockResolvedValue({ data: { appointment: appointment() } });
    mocks.checkIn = vi.fn().mockResolvedValue({
      data: { appointment: appointment({ status: "checked_in" }) },
    });
    await renderPage();
    const input = scan("  TOKEN-2  ");

    await screen.findByText("Sami Ben Ali");
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: en.scanner.checkIn }));
    await waitFor(() =>
      expect(mocks.checkIn).toHaveBeenCalledWith({ appointmentId: "a1", barcode: "TOKEN-2" })
    );
    const badge = await screen.findByText(en.appointment.status.checked_in);
    expect(badge).toHaveAttribute("data-accent-color", "amber");
  });

  it("replaces check-in with an explicit message when the appointment is not today (fr)", async () => {
    const value = appointment({ appointmentDate: futureDate() });
    mocks.resolve = vi.fn().mockResolvedValue({ data: { appointment: value } });
    await renderPage("fr");
    const input = screen.getByLabelText(fr.scanner.barcode);
    fireEvent.change(input, { target: { value: "TOKEN-3" } });
    fireEvent.click(screen.getByRole("button", { name: fr.scanner.resolve }));

    const date = formatDate(value.appointmentDate, "fr", { dateStyle: "full" });
    expect(await screen.findByText(new RegExp(`Rendez-vous prévu le ${date}`))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: fr.scanner.checkIn })).not.toBeInTheDocument();
  });

  it("shows 'ticket not found' for an unknown code", async () => {
    mocks.resolve = vi.fn();
    mocks.resolveError = {
      response: { status: 404, data: { status: "fail", data: { title: "Appointment not found", code: "APPOINTMENT_NOT_FOUND" } } },
    };
    await renderPage("fr");
    expect(screen.getByRole("alert")).toHaveTextContent(fr.scanner.notFound);
    expect(fr.scanner.notFound).toMatch(/Ticket introuvable/);
  });

  it("renders the card in Arabic", async () => {
    mocks.resolve = vi.fn().mockResolvedValue({ data: { appointment: appointment() } });
    await renderPage("ar");
    const input = screen.getByLabelText(ar.scanner.barcode);
    fireEvent.change(input, { target: { value: "TOKEN-4" } });
    fireEvent.click(screen.getByRole("button", { name: ar.scanner.resolve }));

    expect(await screen.findByText(ar.scanner.dateTime)).toBeInTheDocument();
    expect(screen.getByText("أمراض القلب")).toBeInTheDocument();
    expect(screen.getByText("***789")).toHaveAttribute("dir", "ltr");
  });
});
