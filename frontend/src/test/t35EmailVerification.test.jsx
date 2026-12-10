import { StrictMode } from "react";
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
  verifyEmail: null,
  resendVerificationEmail: null,
}));

vi.mock("../hooks/useAuth", () => ({ default: () => mocks.auth }));
vi.mock("../api/authApi", () => ({
  verifyEmail: (...args) => mocks.verifyEmail(...args),
  resendVerificationEmail: (...args) => mocks.resendVerificationEmail(...args),
}));

const { default: VerifyEmailPage } = await import("../pages/VerifyEmailPage");
const { default: EmailVerificationBanner } = await import(
  "../components/auth/EmailVerificationBanner"
);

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
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={[path]}>
            <Theme>{ui}</Theme>
          </MemoryRouter>
        </QueryClientProvider>
      </I18nextProvider>
    </StrictMode>
  );
};

const unverifiedPatient = {
  email: "amal@example.com",
  roles: ["patient"],
  emailVerified: false,
};

const apiFailure = (code) => ({
  response: { status: 400, data: { status: "fail", data: { code } } },
});

describe("T35 verify email page", () => {
  beforeEach(() => {
    mocks.auth = {
      user: unverifiedPatient,
      isAuthenticated: true,
      refreshSession: vi.fn().mockResolvedValue("token"),
    };
    mocks.verifyEmail = vi.fn().mockResolvedValue({ data: { emailVerified: true } });
    mocks.resendVerificationEmail = vi.fn().mockResolvedValue({});
  });

  it("sends the single-use token once and reloads the session on success", async () => {
    await renderUi(<VerifyEmailPage />, { path: "/verify-email?token=abc123" });
    expect(await screen.findByText(en.emailVerification.successText)).toBeInTheDocument();
    expect(mocks.verifyEmail).toHaveBeenCalledTimes(1);
    expect(mocks.verifyEmail.mock.calls[0][0]).toEqual({ token: "abc123" });
    await waitFor(() => expect(mocks.auth.refreshSession).toHaveBeenCalled());
    expect(screen.getByRole("link", { name: en.emailVerification.bookNow })).toHaveAttribute(
      "href",
      "/doctors"
    );
  });

  it("shows the expired-link error and lets the user ask for a new email", async () => {
    mocks.verifyEmail.mockRejectedValue(apiFailure("EMAIL_TOKEN_INVALID"));
    await renderUi(<VerifyEmailPage />, { language: "fr", path: "/verify-email?token=old" });
    expect(await screen.findByRole("alert")).toHaveTextContent(fr.errors.emailTokenInvalid);

    const input = screen.getByLabelText(fr.auth.emailLabel);
    expect(input).toHaveValue("amal@example.com");
    fireEvent.submit(input.closest("form"));
    expect(await screen.findByText(fr.emailVerification.resendSent)).toBeInTheDocument();
    expect(mocks.resendVerificationEmail.mock.calls[0][0]).toEqual({
      email: "amal@example.com",
      locale: "fr",
    });
  });

  it("explains a missing token in Arabic without calling the API", async () => {
    mocks.auth = { user: null, isAuthenticated: false, refreshSession: vi.fn() };
    await renderUi(<VerifyEmailPage />, { language: "ar", path: "/verify-email" });
    expect(screen.getByRole("alert")).toHaveTextContent(ar.errors.emailTokenInvalid);
    expect(screen.getByText(ar.emailVerification.pageTitle)).toBeInTheDocument();
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });
});

describe("T35 email verification banner", () => {
  beforeEach(() => {
    mocks.resendVerificationEmail = vi.fn().mockResolvedValue({});
  });

  it("asks an unverified patient to confirm and resends on request", async () => {
    mocks.auth = { user: unverifiedPatient, isAuthenticated: true };
    await renderUi(<EmailVerificationBanner />);
    expect(
      screen.getByText(en.emailVerification.bannerText.replace("{{email}}", "amal@example.com"))
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: en.emailVerification.resendButton }));
    expect(await screen.findByText(en.emailVerification.resendSent)).toBeInTheDocument();
    expect(mocks.resendVerificationEmail.mock.calls[0][0]).toEqual({
      email: "amal@example.com",
      locale: "en",
    });
  });

  it.each([
    ["a verified patient", { ...unverifiedPatient, emailVerified: true }],
    ["an admin", { roles: ["admin"], emailVerified: false, email: "a@example.com" }],
    ["staff", { roles: ["staff"], emailVerified: false, email: "s@example.com" }],
  ])("is hidden for %s", async (_label, user) => {
    mocks.auth = { user, isAuthenticated: true };
    await renderUi(<EmailVerificationBanner />);
    expect(
      screen.queryByRole("button", { name: en.emailVerification.resendButton })
    ).not.toBeInTheDocument();
  });

  it("maps EMAIL_NOT_VERIFIED to a translated message", async () => {
    const { getApiErrorMessage } = await import("../utils/apiError");
    const t = (key) => key;
    expect(getApiErrorMessage(apiFailure("EMAIL_NOT_VERIFIED"), "x", t)).toBe(
      "errors.emailNotVerified"
    );
  });
});
