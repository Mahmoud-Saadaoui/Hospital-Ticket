import i18next from "i18next";
import { render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({ query: null }));

vi.mock("../hooks/useAppointments", () => ({
  useAllAppointments: () => mocks.query,
}));

const { default: AdminAppointmentsPage } = await import("../pages/admin/AdminAppointmentsPage");

const appointment = {
  _id: "a1",
  appointmentDate: "2099-01-02T08:00:00.000Z",
  barcode: "HOSP-123",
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
      <AdminAppointmentsPage />
    </I18nextProvider>
  );
};

describe("L04 admin appointment list", () => {
  it.each([
    ["en", "Pediatrics"],
    ["fr", "Pédiatrie"],
    ["ar", "طب الأطفال"],
  ])("shows patient, doctor, localized specialty, status and code in %s", async (language, specialty) => {
    mocks.query = { isLoading: false, isError: false, data: { data: { appointments: [appointment] } } };
    await renderIn(language);
    const dict = { en, fr, ar }[language];

    const headers = screen.getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual([
      dict.admin.appointmentDateTime,
      dict.admin.appointmentPatient,
      dict.admin.appointmentDoctor,
      dict.doctor.specialty,
      dict.appointment.status.label,
      dict.admin.appointmentCode,
    ]);
    const row = screen.getAllByRole("row")[1];
    expect(within(row).getByText("Karim Ben Ali")).toBeInTheDocument();
    expect(within(row).getByText("Dr Amal")).toBeInTheDocument();
    expect(within(row).getByText(specialty)).toBeInTheDocument();
    expect(within(row).getByText(dict.appointment.status.checked_in)).toBeInTheDocument();
    expect(within(row).getByText("HOSP-123")).toBeInTheDocument();
  });

  it("shows the empty state, not an error, for an empty list", async () => {
    mocks.query = { isLoading: false, isError: false, data: { data: { appointments: [] } } };
    await renderIn("en");
    expect(screen.getByText(en.admin.noAppointments)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
