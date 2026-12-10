import i18next from "i18next";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { Theme } from "@radix-ui/themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

// jsdom has no ResizeObserver; Radix Checkbox (T42 consent) measures itself with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mocks = vi.hoisted(() => ({ register: null }));

// T37: the Google button reads the clinic query; it has its own test.
vi.mock("../components/auth/GoogleSignInButton", () => ({ default: () => null }));

vi.mock("../hooks/useAuth", () => ({
  default: () => ({ register: mocks.register }),
}));

const { default: Register } = await import("../pages/Register");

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
      <MemoryRouter>
        <Theme>
          <Register />
        </Theme>
      </MemoryRouter>
    </I18nextProvider>
  );
};

describe("T17 register page", () => {
  beforeEach(() => {
    mocks.register = vi.fn();
  });

  it("describes the password policy and requires 10 characters", async () => {
    await renderPage("en");
    const input = screen.getByLabelText(en.auth.passwordLabel);
    expect(input).toHaveAttribute("minLength", "10");
    expect(input).toHaveAttribute("aria-describedby", "register-password-hint");
    expect(screen.getByText(en.auth.passwordHint)).toBeInTheDocument();
  });

  it("shows the hint in Arabic", async () => {
    await renderPage("ar");
    expect(screen.getByText(ar.auth.passwordHint)).toBeInTheDocument();
  });

  it("shows the translated WEAK_PASSWORD error from the API", async () => {
    mocks.register.mockRejectedValue({
      response: { status: 400, data: { status: "fail", data: { code: "WEAK_PASSWORD" } } },
    });
    await renderPage("fr");
    fireEvent.change(screen.getByLabelText(fr.auth.nameLabel), { target: { value: "Sami" } });
    fireEvent.change(screen.getByLabelText(fr.auth.phoneLabel), { target: { value: "+21698765432" } });
    fireEvent.change(screen.getByLabelText(fr.auth.emailLabel), { target: { value: "sami@example.com" } });
    fireEvent.change(screen.getByLabelText(fr.auth.passwordLabel), { target: { value: "12345678901" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.submit(screen.getByLabelText(fr.auth.passwordLabel).closest("form"));
    expect(await screen.findByRole("alert")).toHaveTextContent(fr.errors.weakPassword);
  });
});
