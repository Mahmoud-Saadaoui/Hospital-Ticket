import i18next from "i18next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { Theme } from "@radix-ui/themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({
  me: null,
  mutateAsync: null,
  updateAuthUser: null,
}));

vi.mock("../hooks/useAuth", () => ({
  default: () => ({
    user: { id: "u1", name: "Amal", roles: ["patient"] },
    updateUser: mocks.updateAuthUser,
  }),
}));
vi.mock("../hooks/useUsers", () => ({
  useMe: () => mocks.me,
  useUpdateMe: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}));
vi.mock("../components/profile/PrivacyDataSection", () => ({ default: () => null }));
vi.mock("../hooks/usePassword", () => ({
  useChangePassword: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const { default: Profile } = await import("../pages/Profile");

const profile = {
  id: "u1",
  name: "Amal",
  email: "amal@example.com",
  phone: "+21622123456",
  roles: ["patient"],
};

const renderPage = async (language = "en") => {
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
        <Profile />
      </Theme>
    </I18nextProvider>
  );
};

describe("T13 profile page", () => {
  beforeEach(() => {
    mocks.me = { isPending: false, isError: false, data: { data: { user: profile } } };
    mocks.mutateAsync = vi.fn();
    mocks.updateAuthUser = vi.fn();
  });

  it("has no photo upload and no editable email", async () => {
    const { container } = await renderPage();
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(container.querySelector('input[type="email"]')).toBeNull();
    expect(screen.getByText("amal@example.com")).toBeInTheDocument();
    expect(screen.getByDisplayValue("+21622123456")).toBeInTheDocument();
  });

  it("sends only name and phone, then updates the session name", async () => {
    mocks.mutateAsync.mockResolvedValue({
      data: { user: { ...profile, name: "Amal B", phone: "+21698765432" } },
    });
    await renderPage();
    fireEvent.change(screen.getByDisplayValue("Amal"), { target: { value: "Amal B" } });
    fireEvent.change(screen.getByDisplayValue("+21622123456"), { target: { value: "98765432" } });
    fireEvent.click(screen.getByRole("button", { name: en.common.save }));

    await waitFor(() => expect(screen.getByText(en.profile.saved)).toBeInTheDocument());
    expect(mocks.mutateAsync).toHaveBeenCalledWith({ name: "Amal B", phone: "98765432" });
    expect(mocks.updateAuthUser).toHaveBeenCalledWith({ name: "Amal B" });
    expect(screen.getByDisplayValue("+21698765432")).toBeInTheDocument();
  });

  it("shows a translated error on VALIDATION_ERROR (Arabic)", async () => {
    mocks.mutateAsync.mockRejectedValue({
      response: { status: 400, data: { status: "fail", data: { title: "Invalid phone", code: "VALIDATION_ERROR" } } },
    });
    await renderPage("ar");
    fireEvent.click(screen.getByRole("button", { name: ar.common.save }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ar.errors.invalidRequest);
  });
});
