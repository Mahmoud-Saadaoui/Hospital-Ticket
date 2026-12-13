import i18next from "i18next";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { Theme } from "@radix-ui/themes";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

// jsdom has no ResizeObserver; the Radix consent Checkbox measures itself with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mocks = vi.hoisted(() => ({
  accept: vi.fn(),
  acceptState: {},
  claim: vi.fn(),
  decline: vi.fn(),
  claimState: {},
  profiles: [],
}));

vi.mock("../hooks/useWalkInClaim", () => ({
  useAcceptInvite: () => ({ mutate: mocks.accept, isPending: false, ...mocks.acceptState }),
  useClaimableProfiles: () => ({ data: { data: { profiles: mocks.profiles } } }),
  useClaimWalkIn: () => ({ mutate: mocks.claim, isPending: false, ...mocks.claimState }),
  useDeclineClaim: () => ({ mutate: mocks.decline, isPending: false }),
}));

const { default: AcceptInvitePage } = await import("../pages/AcceptInvitePage");
const { default: ClaimWalkInBanner } = await import("../components/appointments/ClaimWalkInBanner");

const renderWith = async (element, { language = "en", url = "/" } = {}) => {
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
        <MemoryRouter initialEntries={[url]}>{element}</MemoryRouter>
      </Theme>
    </I18nextProvider>
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.acceptState = {};
  mocks.claimState = {};
  mocks.profiles = [];
});

describe("T56 accept invite page", () => {
  const fill = (password, confirm = password) => {
    fireEvent.change(screen.getByLabelText(en.passwordReset.newPasswordLabel), { target: { value: password } });
    fireEvent.change(screen.getByLabelText(en.passwordReset.confirmPasswordLabel), { target: { value: confirm } });
  };

  it("sends the token, the password and the consent", async () => {
    await renderWith(<AcceptInvitePage />, { url: "/accept-invite?token=abc" });
    fill("Correct-Horse-9");
    fireEvent.click(screen.getByRole("button", { name: en.invite.submitButton }));
    expect(screen.getByText(en.errors.consentRequired)).toBeInTheDocument();
    expect(mocks.accept).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: en.invite.submitButton }));
    expect(mocks.accept).toHaveBeenCalledWith({
      token: "abc",
      password: "Correct-Horse-9",
      acceptPrivacy: true,
    });
  });

  it("shows INVITE_INVALID from the API", async () => {
    mocks.acceptState = {
      isError: true,
      error: { response: { status: 400, data: { data: { code: "INVITE_INVALID" } } } },
    };
    await renderWith(<AcceptInvitePage />, { url: "/accept-invite?token=abc" });
    expect(screen.getByText(en.errors.inviteInvalid)).toBeInTheDocument();
  });

  it("refuses a missing token and renders in Arabic", async () => {
    await renderWith(<AcceptInvitePage />, { language: "ar", url: "/accept-invite" });
    expect(screen.getByText(ar.errors.inviteInvalid)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: ar.invite.title })).toBeInTheDocument();
  });
});

describe("T56 claim banner", () => {
  it("renders nothing without claimable profiles", async () => {
    const { container } = await renderWith(<ClaimWalkInBanner />);
    expect(container.querySelector("section")).toBeNull();
  });

  it("asks 'Is this you?' with the name and count, and answers yes or no", async () => {
    mocks.profiles = [{ _id: "w1", firstName: "Sami", lastName: "Ben Ali", appointmentCount: 2 }];
    await renderWith(<ClaimWalkInBanner />);
    expect(
      screen.getByText(en.claim.question.replace("{{name}}", "Sami Ben Ali"))
    ).toBeInTheDocument();
    expect(screen.getByText(en.claim.count.replace("{{count}}", "2"))).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: en.claim.yes }));
    expect(mocks.claim).toHaveBeenCalledWith("w1");
    fireEvent.click(screen.getByRole("button", { name: en.claim.no }));
    expect(mocks.decline).toHaveBeenCalledWith("w1");
  });

  it("explains a CLAIM_CONFLICT", async () => {
    mocks.profiles = [{ _id: "w1", firstName: "Sami", lastName: "", appointmentCount: 1 }];
    mocks.claimState = {
      error: { response: { status: 409, data: { data: { code: "CLAIM_CONFLICT" } } } },
    };
    await renderWith(<ClaimWalkInBanner />);
    await waitFor(() => expect(screen.getByText(en.errors.claimConflict)).toBeInTheDocument());
  });
});
