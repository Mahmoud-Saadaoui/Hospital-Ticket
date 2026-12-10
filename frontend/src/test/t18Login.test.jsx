import i18next from "i18next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { Theme } from "@radix-ui/themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import { getApiErrorMessage } from "../utils/apiError";

const mocks = vi.hoisted(() => ({ login: null, post: null }));

// T37: the Google button reads the clinic query; it has its own test.
vi.mock("../components/auth/GoogleSignInButton", () => ({ default: () => null }));

vi.mock("../hooks/useAuth", () => ({
  default: () => ({ login: mocks.login }),
}));

vi.mock("../api/axiosInstance", () => ({
  default: { post: (...args) => mocks.post(...args), get: vi.fn() },
  clearAccessToken: vi.fn(),
}));

const { default: Login } = await import("../pages/Login");
const authApi = await import("../api/authApi");

const renderPage = async (language = "en") => {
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
      <MemoryRouter>
        <Theme>
          <Login />
        </Theme>
      </MemoryRouter>
    </I18nextProvider>
  );
};

describe("T18 login with email or username", () => {
  beforeEach(() => {
    mocks.login = vi.fn().mockResolvedValue({ data: { roles: ["staff"] } });
    mocks.post = vi.fn().mockResolvedValue({ data: { status: "success" } });
  });

  it.each(["en", "fr", "ar"])("labels the single field 'Email or username' in %s", async (language) => {
    await renderPage(language);
    const strings = { en, fr, ar }[language];
    const input = screen.getByLabelText(strings.auth.identifierLabel);
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveAttribute("autocomplete", "username");
    expect(input).toHaveAttribute("dir", "ltr");
  });

  it("submits a username as the identifier", async () => {
    await renderPage("en");
    fireEvent.change(screen.getByLabelText("Email or username"), { target: { value: "desk.front" } });
    fireEvent.change(screen.getByLabelText(en.auth.passwordLabel), { target: { value: "Correct-Horse-9" } });
    fireEvent.click(screen.getByRole("button", { name: en.auth.loginButton }));
    await waitFor(() =>
      expect(mocks.login).toHaveBeenCalledWith({ identifier: "desk.front", password: "Correct-Horse-9" })
    );
  });

  it("shows the generic invalid-credentials message on failure", async () => {
    mocks.login = vi.fn().mockRejectedValue({
      response: { status: 401, data: { status: "fail", data: { code: "INVALID_CREDENTIALS" } } },
    });
    await renderPage("ar");
    fireEvent.change(screen.getByLabelText(ar.auth.identifierLabel), { target: { value: "staff@clinic.tn" } });
    fireEvent.change(screen.getByLabelText(ar.auth.passwordLabel), { target: { value: "Correct-Horse-9" } });
    fireEvent.click(screen.getByRole("button", { name: ar.auth.loginButton }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ar.errors.invalidCredentials);
  });

  it("the API sends { identifier, password }", async () => {
    await authApi.login({ identifier: "desk.front", password: "Correct-Horse-9" });
    expect(mocks.post).toHaveBeenCalledWith("/auth/login", {
      identifier: "desk.front",
      password: "Correct-Horse-9",
    });
  });

  it("maps the new username error codes", () => {
    const apiError = (code) => ({
      response: { status: 400, data: { status: "fail", data: { title: "x", code } } },
    });
    const translate = (key) => key;
    expect(getApiErrorMessage(apiError("USERNAME_EXISTS"), "", translate)).toBe("errors.usernameExists");
    expect(getApiErrorMessage(apiError("INVALID_USERNAME"), "", translate)).toBe("errors.invalidUsername");
  });
});
