import i18next from "i18next";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import { formatDateTime } from "../utils/date";

const mocks = vi.hoisted(() => ({
  getPublicTicket: vi.fn(),
  getPublicClinic: vi.fn(),
}));
vi.mock("../api/publicTicketApi", () => ({ getPublicTicket: mocks.getPublicTicket }));
vi.mock("../api/clinicApi", () => ({ getPublicClinic: mocks.getPublicClinic }));

const { default: PublicTicketPage } = await import("../pages/PublicTicketPage");
const { default: PrintableTicket } = await import("../components/workspace/PrintableTicket");

const resources = { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } };
const DATE = "2099-03-04T09:30:00.000Z";
const CLINIC = { name: { fr: "Clinique Test", en: "Test Clinic", ar: "عيادة الاختبار" }, phone: "+216 71 000 000" };

const makeI18n = async (language) => {
  const i18n = i18next.createInstance();
  await i18n.init({ lng: language, fallbackLng: "en", resources, interpolation: { escapeValue: false } });
  return i18n;
};

const renderPage = async (language = "en", token = "AbC123_token-01x") => {
  const i18n = await makeI18n(language);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <div dir={i18n.dir(language)}>
          <MemoryRouter initialEntries={[`/t/${token}`]}>
            <Routes>
              <Route path="/t/:token" element={<PublicTicketPage />} />
            </Routes>
          </MemoryRouter>
        </div>
      </I18nextProvider>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  mocks.getPublicTicket.mockReset();
  mocks.getPublicClinic.mockReset();
  mocks.getPublicClinic.mockResolvedValue({
    data: { clinic: { name: CLINIC.name, contact: { phone: CLINIC.phone }, defaultLanguage: "fr" } },
  });
});

describe("T55 public ticket page", () => {
  it("shows the first name, doctor, date, status and clinic phone, and no cancel button", async () => {
    mocks.getPublicTicket.mockResolvedValue({
      data: {
        ticket: {
          status: "booked",
          appointmentDate: DATE,
          patient: { firstName: "Sami" },
          doctor: { name: "Dr Amal" },
          clinic: CLINIC,
        },
      },
    });
    await renderPage("en");

    expect(await screen.findByText("Sami")).toBeInTheDocument();
    expect(mocks.getPublicTicket).toHaveBeenCalledWith("AbC123_token-01x");
    expect(screen.getByText("Dr Amal")).toBeInTheDocument();
    expect(screen.getByText(formatDateTime(DATE, "en"))).toBeInTheDocument();
    expect(screen.getByText("Booked")).toBeInTheDocument();
    expect(screen.getByText("Test Clinic")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: CLINIC.phone })).toHaveAttribute("href", "tel:+21671000000");
    expect(screen.getByText(/To cancel or change, call the clinic/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders in Arabic, right to left", async () => {
    mocks.getPublicTicket.mockResolvedValue({
      data: {
        ticket: {
          status: "booked",
          appointmentDate: DATE,
          patient: { firstName: "سامي" },
          doctor: { name: "Dr Amal" },
          clinic: CLINIC,
        },
      },
    });
    const { container } = await renderPage("ar");
    expect(await screen.findByRole("heading", { name: ar.publicTicket.title })).toBeInTheDocument();
    expect(container.firstChild).toHaveAttribute("dir", "rtl");
    expect(await screen.findByText("عيادة الاختبار")).toBeInTheDocument();
    expect(screen.getByText(ar.appointment.status.booked)).toBeInTheDocument();
  });

  it("shows only the status for a cancelled ticket, with the clinic phone from the settings", async () => {
    mocks.getPublicTicket.mockResolvedValue({ data: { ticket: { status: "cancelled" } } });
    await renderPage("fr");
    expect(await screen.findByText(fr.appointment.status.cancelled)).toBeInTheDocument();
    expect(screen.queryByText("Dr Amal")).toBeNull();
    expect(await screen.findByRole("link", { name: CLINIC.phone })).toBeInTheDocument();
  });

  it("shows a not-found message for an unknown token", async () => {
    mocks.getPublicTicket.mockRejectedValue({
      response: { status: 404, data: { status: "fail", data: { code: "APPOINTMENT_NOT_FOUND", title: "x" } } },
    });
    await renderPage("en", "unknown");
    expect(await screen.findByText(en.publicTicket.notFound)).toBeInTheDocument();
  });
});

describe("T55 printed ticket", () => {
  it("prints the date, doctor, clinic phone and the call-to-change line", async () => {
    const i18n = await makeI18n("en");
    render(
      <I18nextProvider i18n={i18n}>
        <PrintableTicket
          payload={{
            barcodeToken: "AbC123_token-01x",
            appointmentDate: DATE,
            patient: { name: "Sami Ben Ali" },
            doctor: { name: "Dr Amal" },
            clinic: CLINIC,
            barcodeImages: {},
          }}
        />
      </I18nextProvider>
    );
    expect(screen.getByText(formatDateTime(DATE, "en"))).toBeInTheDocument();
    expect(screen.getByText("Dr Amal")).toBeInTheDocument();
    expect(screen.getByText(CLINIC.phone)).toBeInTheDocument();
    expect(screen.getByText("To cancel or change, call the clinic")).toBeInTheDocument();
    expect(screen.getByText("Test Clinic")).toBeInTheDocument();
  });
});
