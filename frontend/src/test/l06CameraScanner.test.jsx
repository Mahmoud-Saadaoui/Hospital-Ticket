import i18next from "i18next";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import fr from "../locales/fr.json";

const mocks = vi.hoisted(() => ({ resolve: null }));

vi.mock("../hooks/useScan", () => ({
  useResolveScan: () => ({ mutateAsync: mocks.resolve, isPending: false, error: null, reset: vi.fn() }),
  useCheckInAppointment: () => ({ mutateAsync: vi.fn(), isPending: false, error: null, reset: vi.fn() }),
}));
vi.mock("../hooks/useSpecialties", () => ({
  useSpecialties: () => ({ data: { data: { specialties: [] } } }),
}));
vi.mock("../hooks/usePrint", () => ({
  usePrintAppointment: () => ({ mutateAsync: vi.fn() }),
}));

const { default: StaffScannerPage } = await import("../pages/StaffScannerPage");

const renderPage = async (language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, fr: { translation: fr }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <StaffScannerPage />
    </I18nextProvider>
  );
};

let track;
let detected;

beforeEach(() => {
  vi.stubEnv("VITE_CAMERA_SCANNER", "true");
  track = { stop: vi.fn() };
  detected = [];
  mocks.resolve = vi.fn().mockResolvedValue({
    data: { appointment: { appointmentId: "a1", status: "booked", patient: { name: "Sami" }, doctor: { name: "Dr Amal" } } },
  });
  window.BarcodeDetector = class {
    static getSupportedFormats = async () => ["qr_code", "code_128", "ean_13"];
    constructor(options) {
      this.options = options;
    }
    detect = async () => detected;
  };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }) },
  });
  Object.defineProperty(HTMLMediaElement.prototype, "readyState", { configurable: true, get: () => 4 });
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  delete window.BarcodeDetector;
  delete navigator.mediaDevices;
});

describe("L06 camera scanner", () => {
  it("reads a code from the webcam and runs the resolve flow, then stops the camera on leave", async () => {
    const { unmount } = await renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.scanner.camera }));
    expect(await screen.findByText(en.scanner.cameraScanning)).toBeInTheDocument();
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ facingMode: "environment" }) })
    );

    detected = [{ rawValue: " TOKEN-L06-TOKEN ", format: "qr_code" }];
    await waitFor(() => expect(mocks.resolve).toHaveBeenCalledWith("TOKEN-L06-TOKEN"));
    expect(await screen.findByText("Sami")).toBeInTheDocument();
    // L07: the input is cleared after a successful scan, ready for the next patient.
    expect(screen.getByLabelText(en.scanner.barcode)).toHaveValue("");
    // The same code is not resolved again while it stays in front of the camera.
    await act(() => new Promise((r) => setTimeout(r, 600)));
    expect(mocks.resolve).toHaveBeenCalledTimes(1);

    unmount();
    expect(track.stop).toHaveBeenCalled();
  });

  it("asks only for QR and Code 128 formats", async () => {
    const spy = vi.fn();
    const Base = window.BarcodeDetector;
    window.BarcodeDetector = class extends Base {
      constructor(options) {
        super(options);
        spy(options);
      }
    };
    window.BarcodeDetector.getSupportedFormats = Base.getSupportedFormats;
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.scanner.camera }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ formats: ["qr_code", "code_128"] }));
  });

  it("stops the camera when switching back to manual entry", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: en.scanner.camera }));
    await screen.findByText(en.scanner.cameraScanning);
    fireEvent.click(screen.getByRole("button", { name: en.scanner.manualFallback }));
    expect(track.stop).toHaveBeenCalled();
  });

  it("shows a translated message when permission is denied", async () => {
    navigator.mediaDevices.getUserMedia.mockRejectedValue(
      Object.assign(new Error("denied"), { name: "NotAllowedError" })
    );
    await renderPage("ar");
    fireEvent.click(screen.getByRole("button", { name: ar.scanner.camera }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ar.scanner.cameraDenied);
  });

  it("shows a translated message when the browser has no BarcodeDetector", async () => {
    delete window.BarcodeDetector;
    await renderPage("fr");
    fireEvent.click(screen.getByRole("button", { name: fr.scanner.camera }));
    expect(await screen.findByRole("alert")).toHaveTextContent(fr.scanner.cameraUnsupported);
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it("hides the camera button when the flag is off", async () => {
    vi.stubEnv("VITE_CAMERA_SCANNER", "false");
    await renderPage();
    expect(screen.queryByRole("button", { name: en.scanner.camera })).not.toBeInTheDocument();
    expect(screen.getByText(en.scanner.cameraDisabled)).toBeInTheDocument();
  });
});
