import i18next from "i18next";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

vi.mock("../api/axiosInstance", () => ({
  default: { get: vi.fn() },
}));

import axiosInstance from "../api/axiosInstance";
import * as doctorsApi from "../api/doctorsApi";
import DoctorCard from "../components/doctors/DoctorCard";

const doctor = {
  id: "d1",
  fullName: "Dr Amal",
  specialty: { id: "s1", name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" } },
  bio: "Cardiologue",
  profilePhoto: { url: "" },
  status: "active",
};

const renderCard = async (language) => {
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
        <DoctorCard doctor={doctor} />
      </MemoryRouter>
    </I18nextProvider>
  );
};

describe("T12 public doctor API migration", () => {
  beforeEach(() => {
    axiosInstance.get.mockReset();
    axiosInstance.get.mockResolvedValue({ data: { status: "success" } });
  });

  it("lists doctors through GET /doctor with specialtyId and page", async () => {
    await doctorsApi.getPublicDoctors({ specialtyId: "s1", page: 2, limit: 5 });
    expect(axiosInstance.get).toHaveBeenCalledWith("/doctor", {
      skipAuth: true,
      params: { specialtyId: "s1", page: 2, limit: 5 },
    });
  });

  it("reads one doctor through GET /doctor/:id", async () => {
    await doctorsApi.getPublicDoctor("d1");
    expect(axiosInstance.get).toHaveBeenCalledWith("/doctor/d1", { skipAuth: true });
  });

  it("no longer exposes the removed legacy endpoints", () => {
    expect(doctorsApi.getSpecialties).toBeUndefined();
    expect(doctorsApi.getDoctorsBySpecialty).toBeUndefined();
  });

  it("renders the card from the safe projection in Arabic", async () => {
    await renderCard("ar");
    expect(screen.getByText("أمراض القلب")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: ar.patient.bookAppointment })).toHaveAttribute(
      "href",
      "/doctors/d1"
    );
  });
});
