import i18next from "i18next";
import { render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({ list: null }));

vi.mock("../hooks/useAppointments", () => ({
  useMyAppointments: () => mocks.list,
  useCancelAppointment: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
}));
// T56: the walk-in claim banner has its own test.
vi.mock("../hooks/useWalkInClaim", () => ({
  useClaimableProfiles: () => ({ data: { data: { profiles: [] } } }),
  useClaimWalkIn: () => ({ mutate: vi.fn() }),
  useDeclineClaim: () => ({ mutate: vi.fn() }),
}));
vi.mock("../hooks/useTicket", () => ({
  useResendTicket: () => ({ mutateAsync: vi.fn(), error: null }),
  useTicketImage: (_id, format) => ({
    data: { qr: "data:image/png;base64,QR", code128: "data:image/png;base64,C" }[format],
  }),
}));

const { default: AppointmentsPage } = await import("../pages/patient/AppointmentsPage");

const base = {
  barcodeToken: "T07Token12345678",
  doctor: { fullName: "Dr Heart" },
};
const upcoming = [
  { ...base, _id: "u1", appointmentDate: "2099-01-10T08:00:00.000Z", status: "booked", canCancel: true },
  { ...base, _id: "u2", appointmentDate: "2099-01-05T09:00:00.000Z", status: "booked", canCancel: false },
];
const past = [
  { ...base, _id: "p1", appointmentDate: "2099-01-02T08:00:00.000Z", status: "completed", canCancel: false },
];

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
      <MemoryRouter>
        <AppointmentsPage />
      </MemoryRouter>
    </I18nextProvider>
  );
};

const sectionOf = (name) => screen.getByRole("heading", { name }).closest("section");

describe("T07 patient my appointments", () => {
  it("separates upcoming and past with status badges and tickets only on upcoming", async () => {
    mocks.list = { isSuccess: true, data: { data: { upcoming, past } } };
    await renderPage();

    const up = sectionOf(en.appointment.upcoming);
    const old = sectionOf(en.appointment.past);
    expect(within(up).getAllByTestId("appointment-status").map((b) => b.textContent)).toEqual([
      en.appointment.status.booked,
      en.appointment.status.booked,
    ]);
    expect(within(up).getAllByTestId("appointment-ticket")).toHaveLength(2);
    expect(within(up).getAllByAltText(en.appointment.qrCode)).toHaveLength(2);
    expect(within(old).getByTestId("appointment-status").textContent).toBe(
      en.appointment.status.completed
    );
    expect(within(old).queryByTestId("appointment-ticket")).toBeNull();
  });

  it("shows cancel only when the server allows it (before the cutoff)", async () => {
    mocks.list = { isSuccess: true, data: { data: { upcoming, past } } };
    await renderPage();

    expect(screen.getAllByRole("button", { name: en.appointment.cancel })).toHaveLength(1);
    expect(screen.getByText(en.appointment.cancelClosed)).toBeTruthy();
  });

  it("shows empty messages for both sections", async () => {
    mocks.list = { isSuccess: true, data: { data: { upcoming: [], past: [] } } };
    await renderPage("fr");
    expect(screen.getByText(fr.appointment.noUpcoming)).toBeTruthy();
    expect(screen.getByText(fr.appointment.noPast)).toBeTruthy();
  });

  it("renders the Arabic labels", async () => {
    mocks.list = { isSuccess: true, data: { data: { upcoming, past } } };
    await renderPage("ar");
    expect(screen.getByRole("heading", { name: ar.appointment.upcoming })).toBeTruthy();
    expect(screen.getByRole("heading", { name: ar.appointment.past })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: ar.appointment.cancel })).toHaveLength(1);
  });
});
