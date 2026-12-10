import i18next from "i18next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { Theme } from "@radix-ui/themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";

const mocks = vi.hoisted(() => ({
  exportMutate: null,
  deleteMutateAsync: null,
  deleteError: null,
  googleCredential: null,
}));

vi.mock("../hooks/usePrivacyData", () => ({
  useExportMyData: () => ({ mutate: mocks.exportMutate, isPending: false, isError: false }),
  useDeleteMyAccount: () => ({
    mutateAsync: mocks.deleteMutateAsync,
    reset: vi.fn(),
    isPending: false,
    isError: Boolean(mocks.deleteError),
    error: mocks.deleteError,
  }),
}));
vi.mock("../components/auth/GoogleSignInButton", () => ({
  default: ({ onCredential }) => (
    <button type="button" onClick={() => onCredential(mocks.googleCredential)}>
      google-reauth
    </button>
  ),
}));

const { default: PrivacyDataSection } = await import("../components/profile/PrivacyDataSection");

const renderSection = async ({ hasPassword = true, language = "en" } = {}) => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <Theme dir={language === "ar" ? "rtl" : "ltr"}>
        <PrivacyDataSection hasPassword={hasPassword} />
      </Theme>
    </I18nextProvider>
  );
};

describe("T43 privacy data section", () => {
  beforeEach(() => {
    mocks.exportMutate = vi.fn();
    mocks.deleteMutateAsync = vi.fn().mockResolvedValue({});
    mocks.deleteError = null;
    mocks.googleCredential = "google-id-token";
  });

  it("downloads the patient's data", async () => {
    await renderSection();
    fireEvent.click(screen.getByRole("button", { name: en.profile.data.exportButton }));
    expect(mocks.exportMutate).toHaveBeenCalledTimes(1);
  });

  it("asks for the password before deleting", async () => {
    await renderSection();
    fireEvent.click(screen.getByRole("button", { name: en.profile.data.deleteButton }));
    expect(await screen.findByText(en.profile.data.deleteWarning)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(en.profile.data.confirmPassword), {
      target: { value: "Correct-Horse-9" },
    });
    fireEvent.click(screen.getByRole("button", { name: en.profile.data.confirmButton }));
    await waitFor(() =>
      expect(mocks.deleteMutateAsync).toHaveBeenCalledWith({ password: "Correct-Horse-9" })
    );
  });

  it("shows a wrong password error inside the dialog", async () => {
    mocks.deleteError = {
      response: { status: 400, data: { data: { code: "CURRENT_PASSWORD_INVALID" } } },
    };
    await renderSection();
    fireEvent.click(screen.getByRole("button", { name: en.profile.data.deleteButton }));
    expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.currentPasswordInvalid);
  });

  it("uses a Google sign-in for an account without a password", async () => {
    await renderSection({ hasPassword: false });
    fireEvent.click(screen.getByRole("button", { name: en.profile.data.deleteButton }));
    expect(await screen.findByText(en.profile.data.confirmGoogle)).toBeInTheDocument();
    expect(screen.queryByLabelText(en.profile.data.confirmPassword)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "google-reauth" }));
    await waitFor(() =>
      expect(mocks.deleteMutateAsync).toHaveBeenCalledWith({ googleCredential: "google-id-token" })
    );
  });

  it("renders in Arabic", async () => {
    await renderSection({ language: "ar" });
    expect(screen.getByText(ar.profile.data.title)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ar.profile.data.deleteButton })).toBeInTheDocument();
  });
});
