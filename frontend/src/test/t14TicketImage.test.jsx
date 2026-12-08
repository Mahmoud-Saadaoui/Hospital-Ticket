import i18next from "i18next";
import { render, screen } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../locales/ar.json";
import en from "../locales/en.json";
import { TestProviders } from "./testProviders";

vi.mock("../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

import axiosInstance from "../api/axiosInstance";
import { getTicketImage } from "../api/ticketApi";
import AppointmentTicket from "../components/appointments/AppointmentTicket";

const pngBlob = (label) => new Blob([label], { type: "image/png" });
const dataUrlOf = (label) => `data:image/png;base64,${btoa(label)}`;

const renderTicket = async (appointment, language = "en") => {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: "en",
    resources: { en: { translation: en }, ar: { translation: ar } },
    interpolation: { escapeValue: false },
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <TestProviders i18n={i18n} queryClient={queryClient} language={language}>
      <AppointmentTicket appointment={appointment} />
    </TestProviders>
  );
};

describe("T14 ticket images on demand", () => {
  beforeEach(() => {
    axiosInstance.get.mockReset();
    axiosInstance.get.mockImplementation((_url, { params }) =>
      Promise.resolve({ data: pngBlob(params.format) })
    );
  });

  it("requests the image as a blob from the ticket-image endpoint and returns a data URL", async () => {
    await expect(getTicketImage({ appointmentId: "a1", format: "qr" })).resolves.toBe(
      dataUrlOf("qr")
    );
    expect(axiosInstance.get).toHaveBeenCalledWith("/appointment/a1/ticket-image", {
      params: { format: "qr" },
      responseType: "blob",
    });
  });

  it("shows the QR and Code 128 loaded for the appointment, then the token", async () => {
    await renderTicket({ _id: "a1", barcodeToken: "T14Token12345678" });

    expect((await screen.findByAltText(en.appointment.qrCode)).getAttribute("src")).toBe(
      dataUrlOf("qr")
    );
    expect((await screen.findByAltText(en.appointment.barcode)).getAttribute("src")).toBe(
      dataUrlOf("code128")
    );
    expect(screen.getByText("T14Token12345678")).toBeInTheDocument();
    expect(axiosInstance.get).toHaveBeenCalledTimes(2);
  });

  it("keeps the token readable when the images fail to load, in Arabic RTL", async () => {
    axiosInstance.get.mockRejectedValue(Object.assign(new Error("Forbidden"), { status: 403 }));
    await renderTicket({ _id: "a1", barcodeToken: "T14Token12345678" }, "ar");

    const token = await screen.findByText("T14Token12345678");
    expect(token.getAttribute("dir")).toBe("ltr");
    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.queryByAltText(ar.appointment.qrCode)).toBeNull();
  });

  it("does not request images without an appointment id", async () => {
    await renderTicket({ barcodeToken: "T14Token12345678" });
    expect(screen.getByText("T14Token12345678")).toBeInTheDocument();
    expect(axiosInstance.get).not.toHaveBeenCalled();
  });
});
