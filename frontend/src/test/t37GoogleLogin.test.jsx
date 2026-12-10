import i18next from "i18next";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import { CLINIC_QUERY_KEY } from "../hooks/useClinic";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mocks = vi.hoisted(() => ({ loginWithGoogle: null, register: null, login: null }));

vi.mock("../hooks/useAuth", () => ({
  default: () => ({
    login: mocks.login,
    register: mocks.register,
    loginWithGoogle: mocks.loginWithGoogle,
  }),
}));

const { default: Login } = await import("../pages/Login");
const { default: Register } = await import("../pages/Register");

const CLIENT_ID = "t37.apps.googleusercontent.com";
let gsi;

const renderPage = async (Page, { language = "en", clientId = CLIENT_ID } = {}) => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(CLINIC_QUERY_KEY, { googleClientId: clientId });
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/start"]}>
          <Theme>
            <Routes>
              <Route path="/start" element={<Page />} />
              <Route path="/" element={<p>home page</p>} />
            </Routes>
          </Theme>
        </MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

// Google sends the ID token to the callback given to initialize().
const signInWithGoogle = async (credential = "google-id-token") => {
  await waitFor(() => expect(gsi.renderButton).toHaveBeenCalled());
  const [{ callback }] = gsi.initialize.mock.calls.at(-1);
  await act(async () => callback({ credential }));
};

const apiFailure = (status, code) => ({
  response: { status, data: { status: "fail", data: { title: "x", code } } },
});

describe("T37 Google sign-in button", () => {
  beforeEach(() => {
    gsi = { initialize: vi.fn(), renderButton: vi.fn() };
    window.google = { accounts: { id: gsi } };
    mocks.loginWithGoogle = vi.fn().mockResolvedValue({ data: { roles: ["patient"] } });
    mocks.login = vi.fn();
    mocks.register = vi.fn();
  });

  afterEach(() => {
    delete window.google;
  });

  it("renders the Google button on the login page with the clinic client ID and UI language", async () => {
    await renderPage(Login, { language: "fr" });
    await waitFor(() => expect(gsi.renderButton).toHaveBeenCalled());
    expect(gsi.initialize.mock.calls.at(-1)[0].client_id).toBe(CLIENT_ID);
    expect(gsi.renderButton.mock.calls.at(-1)[1]).toMatchObject({ text: "signin_with", locale: "fr" });
    expect(screen.getByText(fr.auth.orDivider)).toBeInTheDocument();
  });

  it("signs in with the credential and goes to the home page", async () => {
    await renderPage(Login);
    await signInWithGoogle("abc.def.ghi");
    expect(mocks.loginWithGoogle).toHaveBeenCalledWith({ credential: "abc.def.ghi" });
    expect(await screen.findByText("home page")).toBeInTheDocument();
  });

  it("shows ACCOUNT_LINK_REQUIRED on the register page, in Arabic", async () => {
    mocks.loginWithGoogle.mockRejectedValue(apiFailure(409, "ACCOUNT_LINK_REQUIRED"));
    await renderPage(Register, { language: "ar" });
    await waitFor(() => expect(gsi.renderButton).toHaveBeenCalled());
    expect(gsi.renderButton.mock.calls.at(-1)[1]).toMatchObject({ text: "signup_with", locale: "ar" });
    fireEvent.click(screen.getByRole("checkbox")); // T42 consent
    await signInWithGoogle();
    expect(await screen.findByRole("alert")).toHaveTextContent(ar.errors.accountLinkRequired);
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("explains that staff and admin accounts cannot use Google", async () => {
    mocks.loginWithGoogle.mockRejectedValue(apiFailure(403, "GOOGLE_LOGIN_NOT_ALLOWED"));
    await renderPage(Login);
    await signInWithGoogle();
    expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.googleLoginNotAllowed);
  });

  it("hides the button when the clinic has no Google client ID", async () => {
    await renderPage(Login, { clientId: null });
    expect(screen.queryByTestId("google-signin")).not.toBeInTheDocument();
    expect(screen.queryByText(en.auth.orDivider)).not.toBeInTheDocument();
    expect(gsi.initialize).not.toHaveBeenCalled();
  });
});
