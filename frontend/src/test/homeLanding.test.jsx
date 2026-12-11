import i18next from "i18next";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { Theme } from "@radix-ui/themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const state = { specialties: null, doctors: null, clinic: null };

vi.mock("../hooks/useSpecialties", () => ({ useSpecialties: () => state.specialties }));
vi.mock("../hooks/useDoctors", () => ({ useFeaturedDoctors: () => state.doctors }));
vi.mock("../hooks/useClinic", () => ({
  useClinic: () => ({ data: state.clinic }),
  useClinicBranding: () => ({ name: "Al-Shifaa Center", logoUrl: "" }),
}));

import Home from "../pages/Home";

const query = (data, extra = {}) => ({
  isLoading: false,
  isError: false,
  isSuccess: true,
  data,
  refetch: vi.fn(),
  ...extra,
});

const specialty = { _id: "s1", name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" } };
const doctor = {
  id: "d1",
  fullName: "Dr Amal Ben Ali",
  specialty: { id: "s1", name: specialty.name },
  profilePhoto: { url: "" },
};

const renderHome = async (language = "en") => {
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
          <Home />
        </MemoryRouter>
      </Theme>
    </I18nextProvider>
  );
};

describe("Landing page", () => {
  beforeEach(() => {
    state.specialties = query({ data: { specialties: [specialty], config: { specialtyMode: "multi" } } });
    state.doctors = query({ data: { doctors: [doctor] } });
    state.clinic = { contact: { phone: "+216 71 000 000", email: "contact@clinic.example", address: "" } };
  });

  it("shows the proverb, specialties, doctors and contact", async () => {
    await renderHome("en");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(en.home.proverbA);
    expect(screen.getByRole("link", { name: "Cardiology" })).toHaveAttribute(
      "href",
      "/doctors?specialty=s1"
    );
    expect(screen.getByRole("link", { name: /Dr Amal Ben Ali/ })).toHaveAttribute("href", "/doctors/d1");
    expect(screen.getByRole("link", { name: "+216 71 000 000" })).toHaveAttribute("href", "tel:+21671000000");
    // The time-saving comparison names the clinic.
    expect(screen.getByRole("heading", { name: "With Al-Shifaa Center" })).toBeInTheDocument();
    expect(screen.getByText(en.home.benefit1)).toBeInTheDocument();
    // The empty address row is not rendered.
    expect(screen.queryByText(en.home.contactAddress)).not.toBeInTheDocument();
  });

  it("keeps the product preview out of the tab order", async () => {
    const { container } = await renderHome("en");
    const floats = container.querySelector(".hero__floats");
    expect(floats).toHaveAttribute("inert");
  });

  it("shows designed empty states", async () => {
    state.specialties = query({ data: { specialties: [], config: { specialtyMode: "multi" } } });
    state.doctors = query({ data: { doctors: [] } });
    await renderHome("en");
    expect(screen.getByText(en.home.specialtiesEmpty)).toBeInTheDocument();
    expect(screen.getByText(en.home.doctorsEmpty)).toBeInTheDocument();
  });

  it("shows an error with a working retry", async () => {
    const refetch = vi.fn();
    state.doctors = query(undefined, { isSuccess: false, isError: true, refetch });
    await renderHome("fr");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(fr.home.doctorsError);
    fireEvent.click(screen.getByRole("button", { name: fr.common.retry }));
    expect(refetch).toHaveBeenCalled();
  });

  it("shows loading placeholders", async () => {
    state.specialties = query(undefined, { isSuccess: false, isLoading: true });
    state.doctors = query(undefined, { isSuccess: false, isLoading: true });
    await renderHome("en");
    expect(screen.getAllByRole("status")).toHaveLength(2);
  });

  it("renders in Arabic", async () => {
    await renderHome("ar");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ar.home.proverbB);
    expect(screen.getByRole("link", { name: "أمراض القلب" })).toBeInTheDocument();
  });
});
