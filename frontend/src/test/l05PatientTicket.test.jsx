import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const QR = "data:image/png;base64,QR";
const CODE128 = "data:image/png;base64,CODE128";
const appointment = {
  _id: "a1",
  appointmentDate: "2099-01-02T08:00:00.000Z",
  barcodeToken: "L05Token12345678",
  doctor: { fullName: "Dr Amal" },
};

const mocks = vi.hoisted(() => ({ mutateAsync: null, list: null }));

vi.mock("../hooks/useAuth", () => ({
  default: () => ({ isAuthenticated: true, user: { id: "p1" } }),
}));
vi.mock("../hooks/useAppointments", () => ({
  useCreateAppointment: () => ({ mutateAsync: mocks.mutateAsync, isPending: false, isError: false }),
  useMyAppointments: () => mocks.list,
}));
vi.mock("../hooks/useTicket", () => ({
  useResendTicket: () => ({ mutate: vi.fn(), error: null }),
  // T14: images come from GET /appointment/:id/ticket-image, keyed by appointment id.
  useTicketImage: (appointmentId, format) => ({
    data: appointmentId === "a1" ? { qr: QR, code128: CODE128 }[format] : undefined,
  }),
}));
vi.mock("../hooks/useAvailability", async () => {
  const { getClinicDateKey } = await import("../utils/date");
  return {
    useAvailability: () => ({
      isSuccess: true,
      data: { data: { days: [{ date: getClinicDateKey(new Date()), slots: [{ start: "2099-01-02T08:00:00.000Z", label: "08:00" }] }] } },
    }),
    useRefreshAvailability: () => vi.fn(),
    isSlotConflict: () => false,
  };
});

const { default: AppointmentBookingForm } = await import("../components/appointments/AppointmentBookingForm");
const { default: AppointmentDetailsPage } = await import("../pages/patient/AppointmentDetailsPage");

const renderIn = async (ui, { language = "en", path = "/" } = {}) => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={ui} />
          <Route path="/appointments/:id" element={ui} />
        </Routes>
      </MemoryRouter>
    </I18nextProvider>
  );
};

const ticketParts = (ticket) =>
  [...ticket.children].map((node) => (node.tagName === "IMG" ? node.getAttribute("src") : node.textContent));

describe("L05 patient ticket", () => {
  it("shows the QR first, then the Code 128, then the token on the booking confirmation", async () => {
    mocks.mutateAsync = vi.fn().mockResolvedValue({ data: { appointment } });
    await renderIn(<AppointmentBookingForm doctorId="d1" />);

    const days = within(screen.getByRole("group", { name: en.appointment.date })).getAllByRole("button");
    fireEvent.click(days.find((day) => !day.disabled));
    fireEvent.click(screen.getByRole("button", { name: "08:00" }));
    fireEvent.click(screen.getByRole("button", { name: en.appointment.book }));

    const ticket = await screen.findByTestId("appointment-ticket");
    expect(ticketParts(ticket)).toEqual([QR, CODE128, "L05Token12345678"]);
    expect(within(ticket).getByAltText(en.appointment.qrCode)).toBeTruthy();
  });

  it("shows the same ticket on the details page loaded from the patient list", async () => {
    mocks.list = { isLoading: false, data: { data: { upcoming: [appointment], past: [] } } };
    await renderIn(<AppointmentDetailsPage />, { path: "/appointments/a1" });

    const ticket = screen.getByTestId("appointment-ticket");
    expect(ticketParts(ticket)).toEqual([QR, CODE128, "L05Token12345678"]);
  });

  it("keeps the token left-to-right and translates the QR label in Arabic", async () => {
    mocks.list = { isLoading: false, data: { data: { upcoming: [appointment], past: [] } } };
    await renderIn(<AppointmentDetailsPage />, { language: "ar", path: "/appointments/a1" });

    await waitFor(() => expect(screen.getByAltText(ar.appointment.qrCode)).toBeTruthy());
    expect(screen.getByText("L05Token12345678").getAttribute("dir")).toBe("ltr");
  });
});
