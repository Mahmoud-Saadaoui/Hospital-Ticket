import i18next from "i18next";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({
  getHealth: vi.fn(),
  roles: ["admin"],
}));
vi.mock("../api/healthApi", () => ({ getHealth: mocks.getHealth }));
vi.mock("../api/clinicApi", () => ({ getPublicClinic: vi.fn().mockResolvedValue({ data: { clinic: {} } }) }));
vi.mock("../hooks/useAuth", () => ({
  default: () => ({ hasRole: (role) => mocks.roles.includes(role) }),
}));

const { default: Footer } = await import("../components/Footer");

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

beforeEach(() => {
  mocks.getHealth.mockReset();
  mocks.getHealth.mockResolvedValue({ status: "success", data: { status: "ok", version: "1.2.3" } });
});

const renderFooter = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Theme>
          <MemoryRouter>
            <Footer />
          </MemoryRouter>
        </Theme>
      </QueryClientProvider>
    </I18nextProvider>
  );

describe("T53 version in the admin footer", () => {
  it("shows the version returned by GET /health to an admin", async () => {
    mocks.roles = ["admin"];
    await i18n.changeLanguage("en");
    renderFooter();
    expect(await screen.findByTestId("app-version")).toHaveTextContent("Version 1.2.3");
    expect(mocks.getHealth).toHaveBeenCalledTimes(1);
  });

  it("shows it in Arabic", async () => {
    mocks.roles = ["admin"];
    await i18n.changeLanguage("ar");
    renderFooter();
    expect(await screen.findByTestId("app-version")).toHaveTextContent("الإصدار 1.2.3");
  });

  it.each([[["staff"]], [["patient"]], [[]]])("does not show or fetch it for roles %j", async (roles) => {
    mocks.roles = roles;
    await i18n.changeLanguage("en");
    renderFooter();
    expect(await screen.findByText(/All rights reserved/)).toBeInTheDocument();
    expect(screen.queryByTestId("app-version")).toBeNull();
    expect(mocks.getHealth).not.toHaveBeenCalled();
  });

  it("frontend package.json version equals backend package.json version", async () => {
    const { version: frontend } = (await import("../../package.json")).default;
    const { version: backend } = (await import("../../../backend/package.json")).default;
    expect(frontend).toMatch(/^\d+\.\d+\.\d+$/);
    expect(frontend).toBe(backend);
  });
});
