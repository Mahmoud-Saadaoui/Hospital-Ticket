import i18next from "i18next";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import en from "../locales/en.json";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mocks = vi.hoisted(() => ({ specialties: [] }));
const mutation = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, error: null });

vi.mock("../hooks/useDoctors", () => ({
  useDoctors: () => ({ isLoading: false, data: { data: { doctors: [], pagination: null } } }),
  useCreateDoctor: () => mutation(),
  useUpdateDoctor: () => mutation(),
  useDeleteDoctor: () => mutation(),
  useSuspendDoctor: () => mutation(),
  useReactivateDoctor: () => mutation(),
  useUploadDoctorImage: () => mutation(),
}));

vi.mock("../hooks/useSpecialties", () => ({
  useSpecialties: () => ({
    isSuccess: true,
    data: { data: { config: { specialtyMode: "single" }, specialties: mocks.specialties } },
  }),
}));

import AdminDoctorsPage from "../pages/admin/AdminDoctorsPage";

let i18n;
beforeAll(async () => {
  i18n = i18next.createInstance();
  await i18n.init({ lng: "en", resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
});

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nextProvider i18n={i18n}>
        <Theme>
          <MemoryRouter>
            <AdminDoctorsPage />
          </MemoryRouter>
        </Theme>
      </I18nextProvider>
    </QueryClientProvider>
  );

describe("Add doctor without any specialty", () => {
  it("explains that a specialty is needed and links to the specialties page", () => {
    mocks.specialties = [];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.doctor.create }));

    expect(screen.getByRole("dialog", { name: en.admin.needSpecialtyTitle })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.admin.needSpecialtyAction })).toHaveAttribute(
      "href",
      "/admin/specialties"
    );
    expect(screen.queryByLabelText(en.doctor.fullName)).toBeNull();
  });

  it("opens the doctor form when one specialty exists", () => {
    mocks.specialties = [{ _id: "sp1", localizedName: "General", name: { en: "General" } }];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.doctor.create }));

    expect(screen.queryByRole("dialog", { name: en.admin.needSpecialtyTitle })).toBeNull();
    expect(screen.getByLabelText(en.doctor.fullName)).toBeInTheDocument();
    // Single mode: no selector, but the applied specialty is shown read-only.
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByLabelText(en.doctor.specialty)).toHaveTextContent("General");
  });
});
