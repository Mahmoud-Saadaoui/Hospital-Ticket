import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mutation = () => ({
  mutate: vi.fn(),
  mutateAsync: vi.fn().mockResolvedValue({}),
  reset: vi.fn(),
  isPending: false,
  error: null,
});
const mocks = vi.hoisted(() => ({}));

// jsdom has no ResizeObserver; Radix Checkbox measures itself with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock("../hooks/useUsers", () => ({
  useStaff: () => ({
    data: {
      data: {
        staff: [
          { _id: "s1", name: "Sara", username: "sara", email: "sara@clinic.tn", isActive: true, specialtyIds: [] },
        ],
      },
    },
  }),
  useCreateStaff: () => mocks.create,
  useUpdateStaff: () => mocks.update,
  useSetStaffActive: () => mocks.active,
  useSetStaffPassword: () => mocks.password,
}));

vi.mock("../hooks/useSpecialties", () => ({
  useSpecialties: () => ({
    isSuccess: true,
    data: {
      data: {
        config: { specialtyMode: "multi" },
        specialties: [
          { _id: "sp1", key: "cardio", active: true, localizedName: "Cardiology", name: { en: "Cardiology" } },
          { _id: "sp2", key: "derma", active: true, localizedName: "Dermatology", name: { en: "Dermatology" } },
        ],
      },
    },
  }),
  useCreateSpecialty: () => mocks.createSpecialty,
  useUpdateSpecialty: () => mutation(),
  useDeleteSpecialty: () => mutation(),
}));

const { default: AdminStaffPage } = await import("../pages/admin/AdminStaffPage");
const { default: AdminSpecialtiesPage } = await import("../pages/admin/AdminSpecialtiesPage");
const { default: DoctorTable } = await import("../components/doctors/DoctorTable");

const renderIn = async (ui, language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

beforeEach(() => {
  mocks.create = mutation();
  mocks.update = mutation();
  mocks.active = mutation();
  mocks.password = mutation();
  mocks.createSpecialty = mutation();
});

describe("L03 admin forms", () => {
  it.each(["ar", "fr", "en"])("staff form uses design-system fields in %s", async (language) => {
    const { container } = await renderIn(<AdminStaffPage />, language);
    const t = { ar, fr, en }[language].staff;

    expect(container.querySelectorAll(".rt-TextFieldRoot")).toHaveLength(4);
    expect(container.querySelector("form input:not(.rt-TextFieldInput):not([type=checkbox])")).toBeNull();
    expect(screen.getByLabelText(t.name)).toHaveClass("rt-TextFieldInput");
    expect(screen.getByLabelText(t.username)).toHaveAttribute("dir", "ltr");
    expect(screen.getByLabelText(t.emailOptional)).toHaveAttribute("dir", "ltr");
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  });

  it("creates staff with the chosen specialties", async () => {
    await renderIn(<AdminStaffPage />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ali" } });
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "Ali.B" } });
    fireEvent.change(screen.getByLabelText("Email (optional)"), { target: { value: "ali@clinic.tn" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Str0ng!Pass" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Dermatology" }));
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(mocks.create.mutateAsync).toHaveBeenCalledWith({
        name: "Ali",
        username: "ali.b",
        email: "ali@clinic.tn",
        password: "Str0ng!Pass",
        specialtyIds: ["sp2"],
        allSpecialties: false,
      })
    );
  });

  it("wraps staff email in an LTR bidi isolate", async () => {
    await renderIn(<AdminStaffPage />, "ar");
    const email = screen.getByText("sara@clinic.tn");
    expect(email.tagName).toBe("BDI");
    expect(email).toHaveAttribute("dir", "ltr");
  });

  it("resets a staff password through a dialog instead of window.prompt", async () => {
    const prompt = vi.spyOn(window, "prompt");
    await renderIn(<AdminStaffPage />);
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));

    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("New password"), {
      target: { value: "N3w!Password" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(mocks.password.mutateAsync).toHaveBeenCalledWith({
        id: "s1",
        newPassword: "N3w!Password",
      })
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(prompt).not.toHaveBeenCalled();
    prompt.mockRestore();
  });

  it("keeps the password dialog open and shows the error when the API rejects it", async () => {
    mocks.password.mutateAsync.mockRejectedValue(new Error("weak"));
    mocks.password.error = { response: { data: { data: { code: "WEAK_PASSWORD" } } } };
    await renderIn(<AdminStaffPage />);
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("alert")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("New password"), { target: { value: "x" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mocks.password.mutateAsync).toHaveBeenCalled());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it.each(["ar", "fr", "en"])("specialty form uses design-system fields in %s", async (language) => {
    const { container } = await renderIn(<AdminSpecialtiesPage />, language);
    const t = { ar, fr, en }[language].admin;

    expect(container.querySelectorAll(".rt-TextFieldRoot")).toHaveLength(4);
    expect(screen.getByLabelText(t.specialtyKEY)).toHaveAttribute("dir", "ltr");
    expect(screen.getByLabelText(t.specialtyAR)).toHaveAttribute("dir", "rtl");
  });

  it("creates a specialty with its three names", async () => {
    await renderIn(<AdminSpecialtiesPage />);
    fireEvent.change(screen.getByLabelText("Key"), { target: { value: "neuro" } });
    fireEvent.change(screen.getByLabelText(en.admin.specialtyFR), { target: { value: "Neurologie" } });
    fireEvent.change(screen.getByLabelText(en.admin.specialtyEN), { target: { value: "Neurology" } });
    fireEvent.change(screen.getByLabelText("Arabic name"), { target: { value: "طب الأعصاب" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(mocks.createSpecialty.mutateAsync).toHaveBeenCalledWith({
        key: "neuro",
        name: { fr: "Neurologie", en: "Neurology", ar: "طب الأعصاب" },
      })
    );
  });

  it("renders doctor phone and email as LTR isolates in Arabic", async () => {
    await renderIn(
      <DoctorTable
        doctors={[{ _id: "d1", fullName: "Dr X", email: "x@clinic.tn", phone: "+21627987081" }]}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onSuspend={vi.fn()}
        onReactivate={vi.fn()}
      />,
      "ar"
    );
    for (const value of ["+21627987081", "x@clinic.tn"]) {
      const node = screen.getByText(value);
      expect(node.tagName).toBe("BDI");
      expect(node).toHaveAttribute("dir", "ltr");
    }
  });
});
