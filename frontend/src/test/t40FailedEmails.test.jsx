import i18next from "i18next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Theme } from "@radix-ui/themes";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({ response: null, resend: null }));

vi.mock("../hooks/useUsers", () => ({
  useFailedNotifications: () => mocks.response,
  useResendNotification: () => ({ mutateAsync: mocks.resend }),
}));

const { default: AdminFailedEmailsPage } = await import("../pages/admin/AdminFailedEmailsPage");

const items = [
  {
    _id: "n1",
    type: "appointment_reminder",
    recipient: "j***@example.com",
    attempts: 4,
    lastAttemptAt: "2099-01-01T10:00:00.000Z",
    appointment: {
      _id: "a1",
      barcodeToken: "T40Token",
      appointmentDate: "2099-01-02T08:00:00.000Z",
      status: "booked",
    },
    resendable: true,
  },
  {
    _id: "n2",
    type: "password_reset",
    recipient: "k***@example.com",
    attempts: 1,
    lastAttemptAt: "2099-01-01T09:00:00.000Z",
    appointment: null,
    resendable: false,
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
  return render(
    <I18nextProvider i18n={i18n}>
      <Theme>
        <MemoryRouter>
          <AdminFailedEmailsPage />
        </MemoryRouter>
      </Theme>
    </I18nextProvider>
  );
};

describe("T40 failed emails page", () => {
  beforeEach(() => {
    mocks.response = {
      isLoading: false,
      data: { data: { items, pagination: { page: 1, pages: 1, total: 2 } } },
    };
    mocks.resend = vi.fn().mockResolvedValue({});
  });

  it("lists final failures with an appointment link and resend only where possible", async () => {
    await renderIn("en");
    expect(screen.getByText("Reminder")).toBeInTheDocument();
    expect(screen.getByText("Password reset")).toBeInTheDocument();
    expect(screen.getByText("j***@example.com")).toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/admin/appointments?q=T40Token");
    expect(screen.getAllByRole("button", { name: "Resend" })).toHaveLength(1);
    expect(screen.getByText("Not resendable")).toBeInTheDocument();
  });

  it("resends and shows the result", async () => {
    await renderIn("en");
    fireEvent.click(screen.getByRole("button", { name: "Resend" }));
    expect(mocks.resend).toHaveBeenCalledWith("n1");
    await waitFor(() => expect(screen.getByText("The email was sent.")).toBeInTheDocument());
  });

  it("shows the translated error when a resend fails", async () => {
    mocks.resend = vi.fn().mockRejectedValue({
      response: { data: { status: "fail", data: { code: "EMAIL_SEND_FAILED" } } },
    });
    await renderIn("fr");
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("L'envoi de l'email a échoué.")
    );
  });

  it("renders in Arabic", async () => {
    await renderIn("ar");
    expect(screen.getByRole("heading", { name: "رسائل البريد الفاشلة" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "إعادة الإرسال" })).toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    mocks.response = { isLoading: false, data: { data: { items: [], pagination: { pages: 0 } } } };
    await renderIn("en");
    expect(screen.getByText("No failed emails.")).toBeInTheDocument();
  });
});
