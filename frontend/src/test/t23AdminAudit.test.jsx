import i18next from "i18next";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({ auditCalls: [], response: null }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock("../hooks/useUsers", () => ({
  useAdmins: () => ({
    data: { data: { admins: [{ _id: "a1", name: "Alice", username: "alice" }] } },
  }),
  useAuditLog: (filters) => {
    mocks.auditCalls.push(filters);
    return mocks.response;
  },
}));

import { AUDIT_ACTIONS } from "../utils/auditActions";

const { default: AdminAuditPage } = await import("../pages/admin/AdminAuditPage");

const entries = [
  {
    _id: "e1",
    at: "2026-12-01T09:00:00.000Z",
    action: "staff.update",
    targetType: "User",
    targetId: "6750000000000000000abc12",
    actor: { name: "Alice", username: "alice" },
    meta: { fields: ["name", "specialtyIds"] },
  },
  {
    _id: "e2",
    at: "2026-12-01T08:00:00.000Z",
    action: "clinic.specialty_mode",
    targetType: "ClinicConfig",
    targetId: null,
    actor: null,
    meta: { from: "single", to: "multi" },
  },
];

const renderIn = async (language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Theme>
            <AdminAuditPage />
          </Theme>
        </MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

beforeEach(() => {
  mocks.auditCalls = [];
  mocks.response = {
    isLoading: false,
    data: { data: { entries, pagination: { page: 1, limit: 20, total: 45, pages: 3 } } },
  };
});

describe("T23 admin audit page", () => {
  it("lists entries with translated actions, actors, and changed field names", async () => {
    await renderIn("en");
    expect(screen.getByRole("heading", { name: "Audit log" })).toBeInTheDocument();
    expect(screen.getByText("Staff updated")).toBeInTheDocument();
    expect(screen.getByText("Specialty mode changed")).toBeInTheDocument();
    expect(screen.getByText("Fields: name, specialtyIds")).toBeInTheDocument();
    expect(screen.getByText("System")).toBeInTheDocument();
    expect(screen.getByText("single → multi")).toBeInTheDocument();
  });

  it("asks page 1 first, then the next page, with no filter set", async () => {
    await renderIn("en");
    expect(mocks.auditCalls.at(-1)).toMatchObject({ page: 1, limit: 20 });
    expect(mocks.auditCalls.at(-1).action).toBeUndefined();
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(mocks.auditCalls.at(-1)).toMatchObject({ page: 2 });
  });

  it("sends the date range as full local days", async () => {
    await renderIn("en");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-02" } });
    const last = mocks.auditCalls.at(-1);
    expect(last.from).toBe(new Date("2026-12-01T00:00:00").toISOString());
    expect(last.to).toBe(new Date("2026-12-02T23:59:59.999").toISOString());
    expect(last.page).toBe(1);
  });

  it("shows an empty state", async () => {
    mocks.response = { isLoading: false, data: { data: { entries: [], pagination: { pages: 0 } } } };
    await renderIn("en");
    expect(screen.getByText("No entries.")).toBeInTheDocument();
  });

  it("renders in Arabic RTL", async () => {
    await renderIn("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.getByRole("heading", { name: "سجل التدقيق" })).toBeInTheDocument();
    expect(screen.getByText("تعديل حساب موظف")).toBeInTheDocument();
  });

  it("has every action label in fr, en, and ar", () => {
    for (const locale of [fr, en, ar]) {
      for (const action of AUDIT_ACTIONS) {
        expect(locale.audit.actions[action.replace(".", "_")]).toBeTruthy();
      }
      expect(Object.keys(locale.audit).sort()).toEqual(Object.keys(en.audit).sort());
    }
  });
});
