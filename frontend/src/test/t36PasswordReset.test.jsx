import i18next from "i18next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({
  auth: null,
  forgotPassword: null,
  resetPassword: null,
}));

vi.mock("../hooks/useAuth", () => ({ default: () => mocks.auth }));
vi.mock("../api/authApi", () => ({
  changePassword: vi.fn(),
  forgotPassword: (...args) => mocks.forgotPassword(...args),
  resetPassword: (...args) => mocks.resetPassword(...args),
}));

const { default: ForgotPasswordPage } = await import("../pages/ForgotPasswordPage");
const { default: ResetPasswordPage } = await import("../pages/ResetPasswordPage");

const renderUi = async (ui, { language = "en", path = "/" } = {}) => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <Theme>{ui}</Theme>
        </MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

const apiFailure = (code) => ({
  response: { status: 400, data: { status: "fail", data: { title: "x", code } } },
});

const fillReset = (password, confirm = password) => {
  fireEvent.change(screen.getByLabelText(en.passwordReset.newPasswordLabel), {
    target: { value: password },
  });
  fireEvent.change(screen.getByLabelText(en.passwordReset.confirmPasswordLabel), {
    target: { value: confirm },
  });
  fireEvent.click(screen.getByRole("button", { name: en.passwordReset.submitButton }));
};

describe("T36 forgot and reset password pages", () => {
  beforeEach(() => {
    mocks.auth = { isAuthenticated: false, logout: vi.fn().mockResolvedValue({}) };
    mocks.forgotPassword = vi.fn().mockResolvedValue({ status: "success" });
    mocks.resetPassword = vi.fn().mockResolvedValue({ status: "success" });
  });

  it("forgot sends the identifier and UI language, then shows the generic message", async () => {
    await renderUi(<ForgotPasswordPage />, { language: "ar" });
    fireEvent.change(screen.getByLabelText(ar.auth.identifierLabel), {
      target: { value: "  amal@example.com " },
    });
    fireEvent.click(screen.getByRole("button", { name: ar.passwordReset.sendButton }));
    expect(await screen.findByText(ar.passwordReset.sentText)).toBeInTheDocument();
    expect(mocks.forgotPassword.mock.calls[0][0]).toEqual({
      identifier: "amal@example.com",
      locale: "ar",
    });
  });

  it("reset sends the token and password and logs out a signed-in user", async () => {
    mocks.auth.isAuthenticated = true;
    await renderUi(<ResetPasswordPage />, { path: "/reset-password?token=abc" });
    fillReset("Battery-Staple-42");
    expect(await screen.findByText(en.passwordReset.successText)).toBeInTheDocument();
    expect(mocks.resetPassword.mock.calls[0][0]).toEqual({
      token: "abc",
      password: "Battery-Staple-42",
    });
    await waitFor(() => expect(mocks.auth.logout).toHaveBeenCalled());
  });

  it("blocks mismatched passwords without calling the API", async () => {
    await renderUi(<ResetPasswordPage />, { path: "/reset-password?token=abc" });
    fillReset("Battery-Staple-42", "Battery-Staple-43");
    expect(await screen.findByText(en.passwordReset.mismatch)).toBeInTheDocument();
    expect(mocks.resetPassword).not.toHaveBeenCalled();
  });

  it("shows the weak password error and keeps the form", async () => {
    mocks.resetPassword.mockRejectedValue(apiFailure("WEAK_PASSWORD"));
    await renderUi(<ResetPasswordPage />, { path: "/reset-password?token=abc" });
    fillReset("short");
    expect(await screen.findByText(en.errors.weakPassword)).toBeInTheDocument();
    expect(screen.getByLabelText(en.passwordReset.newPasswordLabel)).toBeInTheDocument();
  });

  it("an invalid token offers a new link", async () => {
    mocks.resetPassword.mockRejectedValue(apiFailure("RESET_TOKEN_INVALID"));
    await renderUi(<ResetPasswordPage />, { path: "/reset-password?token=used" });
    fillReset("Battery-Staple-42");
    expect(await screen.findByText(en.errors.resetTokenInvalid)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.passwordReset.requestNewLink })).toHaveAttribute(
      "href",
      "/forgot-password"
    );
  });

  it("a link without a token shows the error and no form", async () => {
    await renderUi(<ResetPasswordPage />, { path: "/reset-password" });
    expect(screen.getByText(en.errors.resetTokenInvalid)).toBeInTheDocument();
    expect(screen.queryByLabelText(en.passwordReset.newPasswordLabel)).not.toBeInTheDocument();
  });
});
