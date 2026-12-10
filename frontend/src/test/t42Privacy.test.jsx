import i18next from "i18next";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";
import { CLINIC_QUERY_KEY } from "../hooks/useClinic";

// jsdom has no ResizeObserver; Radix Checkbox measures itself with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mocks = vi.hoisted(() => ({
  auth: {},
  acceptPrivacyPolicy: vi.fn(),
  getPublicClinic: vi.fn(),
  getClinicSettings: vi.fn(),
  updateClinicSettings: vi.fn(),
}));

vi.mock("../hooks/useAuth", () => ({ default: () => mocks.auth }));
vi.mock("../api/usersApi", () => ({ acceptPrivacyPolicy: mocks.acceptPrivacyPolicy }));
vi.mock("../api/clinicApi", () => ({
  getPublicClinic: mocks.getPublicClinic,
  getClinicSettings: mocks.getClinicSettings,
  updateClinicSettings: mocks.updateClinicSettings,
  uploadClinicLogo: vi.fn(),
}));

const { default: Register } = await import("../pages/Register");
const { default: PrivacyPage } = await import("../pages/PrivacyPage");
const { default: PrivacyConsentBanner } = await import("../components/auth/PrivacyConsentBanner");
const { default: Footer } = await import("../components/Footer");
const { default: AdminSettingsPage } = await import("../pages/admin/AdminSettingsPage");

const POLICY = { fr: "Texte FR", en: "English text", ar: "النص العربي\nالسطر الثاني", version: 2 };

const renderUi = async (ui, { language = "en", clinic = { privacyPolicy: POLICY } } = {}) => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(CLINIC_QUERY_KEY, clinic);
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Theme>{ui}</Theme>
        </MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth = {
    register: vi.fn().mockResolvedValue({}),
    loginWithGoogle: vi.fn().mockResolvedValue({}),
    updateUser: vi.fn(),
    isAuthenticated: true,
    user: { roles: ["patient"], consentVersion: 1 },
    hasRole: (role) => mocks.auth.user?.roles?.includes(role) === true,
  };
});

const fillRegister = () => {
  fireEvent.change(screen.getByLabelText(en.auth.nameLabel), { target: { value: "Sami" } });
  fireEvent.change(screen.getByLabelText(en.auth.phoneLabel), { target: { value: "+21698765432" } });
  fireEvent.change(screen.getByLabelText(en.auth.emailLabel), { target: { value: "sami@example.com" } });
  fireEvent.change(screen.getByLabelText(en.auth.passwordLabel), { target: { value: "Correct-Horse-9" } });
};

describe("T42 register consent", () => {
  it("refuses to submit until the privacy checkbox is ticked, then sends acceptPrivacy", async () => {
    await renderUi(<Register />);
    fillRegister();
    const form = screen.getByLabelText(en.auth.passwordLabel).closest("form");
    fireEvent.submit(form);
    expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.consentRequired);
    expect(mocks.auth.register).not.toHaveBeenCalled();

    expect(screen.getByRole("link", { name: en.privacy.readPolicy })).toHaveAttribute("href", "/privacy");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.submit(form);
    await waitFor(() => expect(mocks.auth.register).toHaveBeenCalled());
    expect(mocks.auth.register.mock.calls[0][0]).toMatchObject({ acceptPrivacy: true });
  });
});

describe("T42 privacy page", () => {
  it("shows the policy in Arabic, right to left, with line breaks kept", async () => {
    await renderUi(<PrivacyPage />, { language: "ar" });
    expect(screen.getByRole("heading", { name: ar.privacy.title })).toBeInTheDocument();
    const text = screen.getByTestId("privacy-text");
    expect(text).toHaveTextContent("النص العربي");
    expect(text).toHaveAttribute("dir", "rtl");
    expect(text.style.whiteSpace).toBe("pre-wrap");
  });

  it("is linked from the footer", async () => {
    await renderUi(<Footer />);
    expect(screen.getByRole("link", { name: en.footer.privacy })).toHaveAttribute("href", "/privacy");
  });
});

describe("T42 re-accept banner", () => {
  it("asks a patient with an older version to accept, then records the new version", async () => {
    mocks.acceptPrivacyPolicy.mockResolvedValue({ data: { consent: { version: 2 } } });
    await renderUi(<PrivacyConsentBanner />);
    expect(screen.getByText(en.privacy.bannerText, { exact: false })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.privacy.acceptButton }));
    });
    expect(mocks.acceptPrivacyPolicy).toHaveBeenCalledWith({ version: 2 });
    await waitFor(() => expect(mocks.auth.updateUser).toHaveBeenCalledWith({ consentVersion: 2 }));
  });

  it("shows the API error when the version changed meanwhile", async () => {
    mocks.acceptPrivacyPolicy.mockRejectedValue({
      response: { status: 409, data: { status: "fail", data: { code: "POLICY_VERSION_CHANGED" } } },
    });
    // The banner reloads the clinic data to show the newer version.
    mocks.getPublicClinic.mockResolvedValue({
      data: { clinic: { privacyPolicy: { ...POLICY, version: 3 } } },
    });
    await renderUi(<PrivacyConsentBanner />);
    fireEvent.click(screen.getByRole("button", { name: en.privacy.acceptButton }));
    expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.policyVersionChanged);
    await waitFor(() => expect(mocks.getPublicClinic).toHaveBeenCalled());
  });

  it("stays hidden when the version is current, and for staff", async () => {
    mocks.auth.user = { roles: ["patient"], consentVersion: 2 };
    const { unmount } = await renderUi(<PrivacyConsentBanner />);
    expect(screen.queryByRole("button", { name: en.privacy.acceptButton })).toBeNull();
    unmount();

    mocks.auth.user = { roles: ["staff"], consentVersion: null };
    await renderUi(<PrivacyConsentBanner />);
    expect(screen.queryByRole("button", { name: en.privacy.acceptButton })).toBeNull();
  });
});

describe("T42 admin privacy editor", () => {
  it("edits the texts and publishes a new version", async () => {
    mocks.getClinicSettings.mockResolvedValue({
      data: {
        settings: {
          name: { fr: "Clinique", en: "", ar: "" },
          logo: { url: "" },
          contact: { phone: "", email: "", address: "" },
          defaultLanguage: "fr",
          timezone: "Africa/Tunis",
          privacyPolicy: POLICY,
        },
      },
    });
    mocks.updateClinicSettings.mockResolvedValue({ data: { settings: {} } });
    await renderUi(<AdminSettingsPage />);
    const arabic = await screen.findByLabelText(
      en.clinicSettings.privacyText.replace("{{language}}", "العربية")
    );
    expect(arabic).toHaveAttribute("dir", "rtl");
    fireEvent.change(arabic, { target: { value: "نص جديد" } });
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: en.clinicSettings.privacyNewVersion.replace("{{version}}", "3"),
      })
    );
    fireEvent.click(screen.getAllByRole("button", { name: en.common.save })[1]);
    await waitFor(() => expect(mocks.updateClinicSettings).toHaveBeenCalled());
    expect(mocks.updateClinicSettings.mock.calls[0][0]).toEqual({
      privacyPolicy: { fr: "Texte FR", en: "English text", ar: "نص جديد", version: 3 },
    });
  });
});
