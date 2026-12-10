import i18next from "i18next";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { Theme } from "@radix-ui/themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import { getApiErrorMessage } from "../utils/apiError";

const mocks = vi.hoisted(() => ({ roles: ["patient"] }));

vi.mock("../hooks/useAuth", () => ({
  default: () => ({
    user: { id: "u1", name: "Amal", roles: mocks.roles },
    updateUser: vi.fn(),
  }),
}));
vi.mock("../hooks/useUsers", () => ({
  useMe: () => ({
    isPending: false,
    isError: false,
    data: { data: { user: { id: "u1", name: "Amal", phone: "+21622123456", roles: mocks.roles } } },
  }),
  useUpdateMe: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("../components/profile/PrivacyDataSection", () => ({ default: () => null }));
vi.mock("../hooks/usePassword", () => ({
  useChangePassword: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const { default: Profile } = await import("../pages/Profile");

const renderPage = async (language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <Theme>
        <Profile />
      </Theme>
    </I18nextProvider>
  );
};

describe("T19 profile password form", () => {
  beforeEach(() => {
    mocks.roles = ["patient"];
  });

  it("hides the password form for staff and explains why", async () => {
    mocks.roles = ["staff"];
    const { container } = await renderPage();
    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(screen.queryByRole("button", { name: en.profile.changePassword })).toBeNull();
    expect(screen.getByText(en.profile.passwordManagedByAdmin)).toBeInTheDocument();
  });

  it("explains it in Arabic for staff", async () => {
    mocks.roles = ["staff"];
    await renderPage("ar");
    expect(screen.getByText(ar.profile.passwordManagedByAdmin)).toBeInTheDocument();
  });

  it.each([[["patient"]], [["admin"]]])("shows the form for %j", async (roles) => {
    mocks.roles = roles;
    const { container } = await renderPage();
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(2);
    expect(screen.getByRole("button", { name: en.profile.changePassword })).toBeInTheDocument();
    expect(screen.queryByText(en.profile.passwordManagedByAdmin)).toBeNull();
  });

  it("translates PASSWORD_MANAGED_BY_ADMIN", () => {
    const error = {
      response: {
        status: 403,
        data: { status: "fail", data: { title: "x", code: "PASSWORD_MANAGED_BY_ADMIN" } },
      },
    };
    const t = (key) => key.split(".").reduce((node, part) => node?.[part], en);
    expect(getApiErrorMessage(error, "fallback", t)).toBe(en.errors.passwordManagedByAdmin);
  });
});
