import i18next from "i18next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";

const mutation = () => ({
  mutate: vi.fn(),
  mutateAsync: vi.fn().mockResolvedValue({}),
  reset: vi.fn(),
  isPending: false,
  error: null,
});
const mocks = vi.hoisted(() => ({}));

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
          { _id: "s1", name: "Desk", username: "desk", isActive: true, specialtyIds: [], allSpecialties: true },
        ],
      },
    },
  }),
  useCreateStaff: () => mocks.create,
  useUpdateStaff: () => mocks.update,
  useSetStaffActive: () => mutation(),
  useSetStaffPassword: () => mutation(),
}));

vi.mock("../hooks/useSpecialties", () => ({
  useSpecialties: () => ({
    isSuccess: true,
    data: {
      data: {
        config: { specialtyMode: mocks.mode },
        specialties: [
          { _id: "sp1", key: "cardio", active: true, localizedName: "Cardiology", name: { en: "Cardiology" } },
        ],
      },
    },
  }),
}));

const { default: AdminStaffPage } = await import("../pages/admin/AdminStaffPage");

const renderIn = async (language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <AdminStaffPage />
        </MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

beforeEach(() => {
  mocks.mode = "multi";
  mocks.create = mutation();
  mocks.update = mutation();
});

describe("T21 all-specialties toggle", () => {
  it("hides the specialty list and sends the flag when toggled on", async () => {
    await renderIn();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    fireEvent.click(screen.getByRole("switch", { name: en.staff.allSpecialties }));
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Front" } });
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "front" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Str0ng!Pass" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(mocks.create.mutateAsync).toHaveBeenCalledWith({
        name: "Front",
        username: "front",
        password: "Str0ng!Pass",
        specialtyIds: [],
        allSpecialties: true,
      })
    );
  });

  it("shows the flag in the list and loads it when editing", async () => {
    await renderIn();
    expect(screen.getAllByText(en.staff.allSpecialties).length).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("switch", { name: en.staff.allSpecialties })).toBeChecked();
  });

  it("labels the toggle in Arabic", async () => {
    await renderIn("ar");
    expect(screen.getByRole("switch", { name: ar.staff.allSpecialties })).toBeInTheDocument();
  });

  it("does not show or send the flag in single mode", async () => {
    mocks.mode = "single";
    await renderIn();
    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mocks.update.mutateAsync).toHaveBeenCalledWith({
        staffId: "s1",
        payload: { name: "Desk", specialtyIds: [] },
      })
    );
  });
});
