import i18next from "i18next";
import { render, screen, within } from "@testing-library/react";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({ query: null }));

// T08: the admin page renders the shared workspace.
vi.mock("../hooks/useWorkspace", () => ({ useWorkspace: () => mocks.query }));
vi.mock("../hooks/useAuth", () => ({ default: () => ({ user: { name: "Admin" }, hasRole: (role) => role === "admin" }) }));
vi.mock("../hooks/useSpecialties", () => ({
  useSpecialties: () => ({ data: { data: { specialties: [], config: { specialtyMode: "multi" } } } }),
}));
vi.mock("../hooks/useDoctors", () => ({ useDoctorsBySpecialty: () => ({}) }));
vi.mock("../hooks/useScan", () => ({ useCheckInAppointment: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("../hooks/useAppointments", () => ({
  useCancelAppointment: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("../hooks/usePrint", () => ({ usePrintAppointment: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("../hooks/useTicket", () => ({ useResendTicket: () => ({ mutateAsync: vi.fn() }) }));

const { default: AdminAppointmentsPage } = await import("../pages/admin/AdminAppointmentsPage");

const appointment = {
  _id: "a1",
  appointmentDate: "2099-01-02T08:00:00.000Z",
  barcodeToken: "L04Token12345678",
  status: "checked_in",
  patient: { name: "Karim Ben Ali" },
  doctor: { _id: "d1", fullName: "Dr Amal" },
  specialty: { _id: "s1", key: "pediatrics", name: { fr: "Pédiatrie", en: "Pediatrics", ar: "طب الأطفال" } },
};

const renderIn = async (language = "en") => {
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
          <AdminAppointmentsPage />
        </MemoryRouter>
      </Theme>
    </I18nextProvider>
  );
};

describe("L04 admin appointment list", () => {
  it.each([
    ["en", "Pediatrics"],
    ["fr", "Pédiatrie"],
    ["ar", "طب الأطفال"],
  ])("shows patient, doctor, localized specialty, status and code in %s", async (language, specialty) => {
    mocks.query = { isLoading: false, isError: false, isSuccess: true, data: { data: { items: [appointment], counts: {} } } };
    await renderIn(language);
    const dict = { en, fr, ar }[language];

    const headers = screen.getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual([
      dict.workspace.time,
      dict.admin.appointmentPatient,
      dict.admin.appointmentDoctor,
      dict.doctor.specialty,
      dict.appointment.status.label,
      dict.workspace.actions,
    ]);
    const row = screen.getByText("Karim Ben Ali").closest("tr");
    expect(within(row).getByText("Karim Ben Ali")).toBeInTheDocument();
    expect(within(row).getByText("Dr Amal")).toBeInTheDocument();
    expect(within(row).getByText(specialty)).toBeInTheDocument();
    expect(within(row).getByText(dict.appointment.status.checked_in)).toBeInTheDocument();
    // T57: the ticket code moved from a column to the row's "⋯" menu.
    expect(within(row).queryByText("L04Token12345678")).toBeNull();
  });

  it("shows the empty state, not an error, for an empty list", async () => {
    mocks.query = { isLoading: false, isError: false, isSuccess: true, data: { data: { items: [], counts: {} } } };
    await renderIn("en");
    expect(screen.getByText(en.workspace.empty)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
