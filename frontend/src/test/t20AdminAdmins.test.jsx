import i18next from "i18next";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import { getApiErrorMessage } from "../utils/apiError";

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

vi.mock("../hooks/useAuth", () => ({
  default: () => ({ user: { id: "a1", roles: ["admin"] } }),
}));

vi.mock("../hooks/useUsers", () => ({
  useAdmins: () => ({
    data: {
      data: {
        admins: [
          { _id: "a1", name: "Me Admin", username: "me", isActive: true },
          { _id: "a2", name: "Other Admin", username: "other", email: "other@clinic.tn", isActive: true },
        ],
      },
    },
  }),
  useCreateAdmin: () => mocks.create,
  useUpdateAdmin: () => mocks.update,
  useSetAdminActive: () => mocks.active,
  useDemoteAdmin: () => mocks.demote,
  useSetAdminPassword: () => mocks.password,
}));

vi.mock("../hooks/useSpecialties", () => ({
  useSpecialties: () => ({
    isSuccess: true,
    data: {
      data: {
        config: { specialtyMode: "multi" },
        specialties: [
          { _id: "sp1", key: "cardio", active: true, localizedName: "Cardiology", name: { en: "Cardiology" } },
        ],
      },
    },
  }),
}));

const { default: AdminAdminsPage } = await import("../pages/admin/AdminAdminsPage");

const renderIn = async (language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <AdminAdminsPage />
        </MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>
  );
  return i18n;
};

const cardOf = (name) => screen.getByText(name).closest(".rt-Card");

beforeEach(() => {
  mocks.create = mutation();
  mocks.update = mutation();
  mocks.active = mutation();
  mocks.demote = mutation();
  mocks.password = mutation();
});

describe("T20 admin accounts page", () => {
  it("creates an administrator with a lowercased username and no empty email", async () => {
    await renderIn();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "New Admin" } });
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "New.Admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Str0ng!Pass" } });
    fireEvent.click(screen.getByRole("button", { name: en.admins.create }));
    await waitFor(() =>
      expect(mocks.create.mutateAsync).toHaveBeenCalledWith({
        name: "New Admin",
        username: "new.admin",
        password: "Str0ng!Pass",
      })
    );
  });

  it("hides deactivate, reset, and demote on the signed-in admin's own card", async () => {
    await renderIn();
    const own = cardOf("Me Admin");
    expect(within(own).getByText(en.admins.you)).toBeInTheDocument();
    expect(within(own).queryByRole("button", { name: en.staff.deactivate })).toBeNull();
    expect(within(own).queryByRole("button", { name: en.staff.resetPassword })).toBeNull();
    expect(within(own).queryByRole("button", { name: en.admins.demote })).toBeNull();

    const other = cardOf("Other Admin");
    fireEvent.click(within(other).getByRole("button", { name: en.staff.deactivate }));
    expect(mocks.active.mutate).toHaveBeenCalledWith({ id: "a2", isActive: false });
  });

  it("shows the LAST_ADMIN error translated", async () => {
    mocks.active.error = { response: { status: 409, data: { data: { code: "LAST_ADMIN" } } } };
    await renderIn();
    expect(screen.getByRole("alert")).toHaveTextContent(en.errors.lastAdmin);
  });

  it("demotes with the chosen specialties in multi mode", async () => {
    await renderIn();
    fireEvent.click(within(cardOf("Other Admin")).getByRole("button", { name: en.admins.demote }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Cardiology" }));
    fireEvent.click(within(dialog).getByRole("button", { name: en.admins.demote }));
    await waitFor(() =>
      expect(mocks.demote.mutateAsync).toHaveBeenCalledWith({ id: "a2", specialtyIds: ["sp1"] })
    );
  });

  it("resets another admin's password through the dialog", async () => {
    await renderIn();
    fireEvent.click(within(cardOf("Other Admin")).getByRole("button", { name: en.staff.resetPassword }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(en.staff.newPassword), {
      target: { value: "N3w!Password" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: en.common.save }));
    await waitFor(() =>
      expect(mocks.password.mutateAsync).toHaveBeenCalledWith({ id: "a2", newPassword: "N3w!Password" })
    );
  });

  it("renders in Arabic RTL with LTR usernames and emails", async () => {
    await renderIn("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.getByRole("heading", { name: ar.admin.admins })).toBeInTheDocument();
    const email = screen.getByText("other@clinic.tn");
    expect(email.tagName).toBe("BDI");
    expect(email).toHaveAttribute("dir", "ltr");
  });

  it.each(["LAST_ADMIN", "CANNOT_TARGET_SELF", "ADMIN_NOT_FOUND"])(
    "maps %s to a string in every language",
    async (code) => {
      for (const language of ["fr", "en", "ar"]) {
        const i18n = await renderIn(language);
        const message = getApiErrorMessage(
          { response: { data: { data: { code, title: "raw" } } } },
          "fallback",
          i18n.t.bind(i18n)
        );
        expect(message).not.toBe("raw");
      }
    }
  );
});
