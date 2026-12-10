import i18next from "i18next";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mocks = vi.hoisted(() => ({
  getWorkspace: vi.fn(),
  getScheduleConflicts: vi.fn(),
  bulkCancelAppointments: vi.fn(),
  getAdminOverview: vi.fn(),
}));
vi.mock("../api/workspaceApi", () => mocks);

const { default: AdminDashboardPage } = await import("../pages/admin/AdminDashboardPage");

const counts = (overrides = {}) => {
  const base = { booked: 0, checked_in: 0, completed: 0, cancelled: 0, no_show: 0, ...overrides };
  return { ...base, total: Object.values(base).reduce((a, b) => a + b, 0) };
};
const KEYS = ["settings", "logo", "hours", "specialties", "doctors", "staff", "privacy"];
const checklist = (missing = []) => ({
  complete: missing.length === 0,
  items: KEYS.map((key) => ({ key, done: !missing.includes(key) })),
});
const overview = ({ missing = [], rate = 0.25 } = {}) => ({
  status: "success",
  data: {
    today: {
      date: "2099-03-10",
      counts: counts({ booked: 3, checked_in: 1, completed: 2 }),
      bySpecialty: [
        {
          specialty: { _id: "s1", key: "cardio", name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" } },
          counts: counts({ booked: 3, checked_in: 1 }),
        },
        {
          specialty: { _id: "s2", key: "derma", name: { fr: "Dermatologie", en: "Dermatology", ar: "الجلدية" } },
          counts: counts({ completed: 2 }),
        },
      ],
    },
    next7Days: Array.from({ length: 7 }, (_, i) => ({ date: `2099-03-${11 + i}`, count: i === 0 ? 5 : 0 })),
    noShow: { days: 30, noShow: rate === null ? 0 : 1, total: rate === null ? 0 : 4, rate },
    checklist: checklist(missing),
  },
});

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

const renderPage = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <Theme>
          <MemoryRouter>
            <AdminDashboardPage />
          </MemoryRouter>
        </Theme>
      </QueryClientProvider>
    </I18nextProvider>
  );
};

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage("en");
  mocks.getScheduleConflicts.mockResolvedValue({
    status: "success",
    data: { items: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } },
  });
});

describe("T45 admin overview", () => {
  it("shows today's counts, the per-specialty table, the 7-day load and the no-show rate", async () => {
    mocks.getAdminOverview.mockResolvedValue(overview());
    renderPage();
    expect(await screen.findByText("Today (6 appointments)")).toBeInTheDocument();
    expect(within(screen.getByTestId("today-booked")).getByText("3")).toBeInTheDocument();
    expect(within(screen.getByTestId("today-completed")).getByText("2")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Today by specialty" });
    expect(within(table).getByRole("rowheader", { name: "Cardiology" })).toBeInTheDocument();
    expect(within(table).getByRole("rowheader", { name: "Dermatology" })).toBeInTheDocument();
    expect(within(screen.getByTestId("load-2099-03-11")).getByText("5")).toBeInTheDocument();
    expect(screen.getAllByTestId(/^load-/)).toHaveLength(7);
    expect(screen.getByTestId("no-show-rate")).toHaveTextContent("25%");
    expect(screen.getByText("1 no-shows out of 4 past appointments")).toBeInTheDocument();
  });

  it("lists missing setup steps with a link to fix each one", async () => {
    mocks.getAdminOverview.mockResolvedValue(overview({ missing: ["logo", "doctors", "privacy"] }));
    renderPage();
    expect(await screen.findByText("Setup checklist")).toBeInTheDocument();
    const logo = screen.getByTestId("checklist-logo");
    expect(within(logo).getByText("Missing")).toBeInTheDocument();
    expect(within(logo).getByRole("link", { name: "Set up" })).toHaveAttribute("href", "/admin/settings");
    expect(within(screen.getByTestId("checklist-doctors")).getByRole("link")).toHaveAttribute(
      "href",
      "/admin/doctors"
    );
    const hours = screen.getByTestId("checklist-hours");
    expect(within(hours).getByText("Done")).toBeInTheDocument();
    expect(within(hours).queryByRole("link")).toBeNull();
  });

  it("hides the checklist once everything is complete", async () => {
    mocks.getAdminOverview.mockResolvedValue(overview({ rate: null }));
    renderPage();
    await screen.findByText("Today (6 appointments)");
    expect(screen.queryByText("Setup checklist")).toBeNull();
    expect(screen.getByTestId("no-show-rate")).toHaveTextContent("—");
    expect(screen.getByText("No past appointments in this period.")).toBeInTheDocument();
  });

  it("shows an error when the overview cannot load", async () => {
    mocks.getAdminOverview.mockRejectedValue(
      Object.assign(new Error("Request failed"), {
        response: { status: 403, data: { status: "fail", data: { title: "Forbidden", code: "FORBIDDEN" } } },
        request: {},
      })
    );
    renderPage();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("renders in Arabic", async () => {
    await i18n.changeLanguage("ar");
    mocks.getAdminOverview.mockResolvedValue(overview({ missing: ["staff"] }));
    renderPage();
    expect(await screen.findByText("قائمة الإعداد")).toBeInTheDocument();
    expect(screen.getByText("الأيام السبعة القادمة")).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "أمراض القلب" })).toBeInTheDocument();
  });
});
