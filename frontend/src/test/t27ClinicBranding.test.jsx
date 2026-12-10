import i18next from "i18next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mocks = vi.hoisted(() => ({
  getPublicClinic: vi.fn(),
  getClinicSettings: vi.fn(),
  updateClinicSettings: vi.fn(),
  uploadClinicLogo: vi.fn(),
}));
vi.mock("../api/clinicApi", () => mocks);
vi.mock("../api/healthApi", () => ({ getHealth: vi.fn().mockResolvedValue({ data: { version: "1.0.0" } }) }));
vi.mock("../hooks/useTheme", () => ({ default: () => ({ setTheme: vi.fn() }) }));
vi.mock("../hooks/useAuth", () => ({
  default: () => ({
    user: { name: "Admin" },
    isAuthenticated: true,
    hasRole: (role) => role === "admin",
    isStaff: false,
    logout: vi.fn(),
  }),
}));

const { applyClinicDefaultLanguage, chooseLanguage, LANGUAGE_STORAGE_KEY } = await import(
  "../config/i18n"
);
const { default: ClinicGate } = await import("../components/common/ClinicGate");
const { Header } = await import("../components/Header");
const { default: Footer } = await import("../components/Footer");
const { default: AdminSettingsPage } = await import("../pages/admin/AdminSettingsPage");

const LOGO = "https://res.cloudinary.com/demo/image/upload/logo.png";
const PUBLIC_CLINIC = {
  timezone: "Africa/Tunis",
  name: { fr: "Clinique Lumière", en: "Light Clinic", ar: "عيادة النور" },
  logo: { url: LOGO },
  contact: { phone: "", email: "", address: "" },
  defaultLanguage: "ar",
};
const SETTINGS = {
  name: { fr: "Clinique Lumière", en: "Light Clinic", ar: "عيادة النور" },
  logo: { url: LOGO },
  contact: { phone: "+216 71 000 000", email: "contact@clinic.example", address: "1 rue" },
  defaultLanguage: "fr",
  emailSenderName: "Clinique Lumiere",
  cancellationCutoffHours: 24,
  noShowGraceMinutes: 60,
  retentionYears: 7,
  remindersEnabled: false,
  timezone: "Africa/Tunis",
};

let i18n;
beforeAll(async () => {
  i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    lng: "en",
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
});

const renderWith = (ui) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <Theme>
          <MemoryRouter>{ui}</MemoryRouter>
        </Theme>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage("en");
  mocks.getPublicClinic.mockResolvedValue({ data: { clinic: PUBLIC_CLINIC } });
  mocks.getClinicSettings.mockResolvedValue({ data: { settings: SETTINGS } });
});
afterEach(() => vi.clearAllMocks());

describe("T27 clinic default language", () => {
  it("gives a new visitor the clinic default language", async () => {
    applyClinicDefaultLanguage("ar", i18n);
    await waitFor(() => expect(i18n.language).toBe("ar"));
  });

  it("keeps a language the visitor picked", async () => {
    await chooseLanguage("fr", i18n);
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("fr");
    applyClinicDefaultLanguage("ar", i18n);
    expect(i18n.language).toBe("fr");
  });

  it("ignores an unsupported default", () => {
    applyClinicDefaultLanguage("de", i18n);
    expect(i18n.language).toBe("en");
  });
});

describe("T27 branding in header, footer and title", () => {
  it("shows the clinic name and logo and sets the document title", async () => {
    renderWith(
      <ClinicGate>
        <Header />
        <Footer />
      </ClinicGate>
    );
    expect(await screen.findAllByText("Light Clinic")).toHaveLength(2);
    expect(screen.getByTestId("clinic-logo")).toHaveAttribute("src", LOGO);
    await waitFor(() => expect(document.title).toBe("Light Clinic"));
  });

  it("follows the current language in Arabic", async () => {
    await i18n.changeLanguage("ar");
    renderWith(
      <ClinicGate>
        <Header />
      </ClinicGate>
    );
    expect(await screen.findByText("عيادة النور")).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe("عيادة النور"));
  });

  it("falls back to the app name when the clinic has no name", async () => {
    mocks.getPublicClinic.mockResolvedValue({
      data: { clinic: { ...PUBLIC_CLINIC, name: { fr: "", en: "", ar: "" }, logo: { url: "" } } },
    });
    renderWith(
      <ClinicGate>
        <Header />
      </ClinicGate>
    );
    expect(await screen.findByText(en.header.appName)).toBeInTheDocument();
    expect(screen.queryByTestId("clinic-logo")).not.toBeInTheDocument();
  });
});

describe("T27 failed clinic load", () => {
  it("renders the header with the app name once, without refetch loops", async () => {
    mocks.getPublicClinic.mockRejectedValue(new Error("network"));
    renderWith(
      <ClinicGate>
        <Header />
        <Footer />
      </ClinicGate>
    );
    expect(await screen.findAllByText(en.header.appName)).toHaveLength(2);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.getPublicClinic).toHaveBeenCalledTimes(1);
  });
});

describe("T27 admin settings page", () => {
  it("loads the settings and saves the edited form", async () => {
    mocks.updateClinicSettings.mockResolvedValue({
      data: { settings: { ...SETTINGS, name: { ...SETTINGS.name, en: "New Clinic" } } },
    });
    renderWith(<AdminSettingsPage />);
    const nameEn = await screen.findByLabelText(en.clinicSettings.nameEn);
    expect(nameEn).toHaveValue("Light Clinic");
    expect(screen.getByText("Africa/Tunis")).toBeInTheDocument();

    fireEvent.change(nameEn, { target: { value: "New Clinic" } });
    fireEvent.change(screen.getByLabelText(en.clinicSettings.cancellationCutoffHours), {
      target: { value: "12" },
    });
    // The first Save belongs to the general settings; the second to the T42 privacy policy.
    fireEvent.click(screen.getAllByRole("button", { name: en.common.save })[0]);

    expect(await screen.findByText(en.clinicSettings.saved)).toBeInTheDocument();
    const patch = mocks.updateClinicSettings.mock.calls[0][0];
    expect(patch).toMatchObject({
      name: { fr: "Clinique Lumière", en: "New Clinic", ar: "عيادة النور" },
      cancellationCutoffHours: 12,
      noShowGraceMinutes: 60,
      retentionYears: 7,
      remindersEnabled: false,
    });
    expect(patch).not.toHaveProperty("timezone");
  });

  it("marks the invalid field from a VALIDATION_ERROR", async () => {
    mocks.updateClinicSettings.mockRejectedValue({
      response: {
        status: 400,
        data: {
          status: "fail",
          data: {
            title: "Invalid clinic settings",
            code: "VALIDATION_ERROR",
            errors: [{ field: "contact.email", message: "Invalid email" }],
          },
        },
      },
    });
    renderWith(<AdminSettingsPage />);
    const email = await screen.findByLabelText(en.clinicSettings.email);
    fireEvent.change(email, { target: { value: "not-an-email" } });
    fireEvent.click(screen.getAllByRole("button", { name: en.common.save })[0]);

    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getByText(en.clinicSettings.invalidField)).toBeInTheDocument();
    expect(screen.getByText(en.errors.invalidRequest)).toBeInTheDocument();
  });

  it("previews and uploads a logo, and refuses a file over 1 MB", async () => {
    const createObjectURL = vi.fn(() => "blob:preview");
    globalThis.URL.createObjectURL = createObjectURL;
    globalThis.URL.revokeObjectURL = vi.fn();
    mocks.uploadClinicLogo.mockResolvedValue({ data: { logo: { url: LOGO } } });

    renderWith(<AdminSettingsPage />);
    const input = await screen.findByLabelText(en.clinicSettings.chooseLogo);
    const uploadButton = screen.getByRole("button", { name: en.clinicSettings.uploadLogo });
    expect(uploadButton).toBeDisabled();

    const big = new File([new Uint8Array(1024 * 1024 + 1)], "big.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [big] } });
    expect(await screen.findByText(en.clinicSettings.logoTooLarge)).toBeInTheDocument();
    expect(uploadButton).toBeDisabled();

    const svg = new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" });
    fireEvent.change(input, { target: { files: [svg] } });
    expect(await screen.findByText(en.errors.invalidFileFormat)).toBeInTheDocument();

    const png = new File([new Uint8Array(10)], "logo.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [png] } });
    await waitFor(() =>
      expect(screen.getByAltText(en.clinicSettings.logoPreview)).toHaveAttribute("src", "blob:preview")
    );
    fireEvent.click(uploadButton);
    expect(await screen.findByText(en.clinicSettings.logoSaved)).toBeInTheDocument();
    expect(mocks.uploadClinicLogo).toHaveBeenCalledWith(png, expect.anything());
  });
});
