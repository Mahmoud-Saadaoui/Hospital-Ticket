const {
  generateBarcodeToken,
  generateBarcodeImages,
  resolveBarcodeLookup,
} = require("../services/barcodeService");

describe("TASK-26 secure barcodes", () => {
  it("generates unpredictable 16-character tokens", () => {
    const first = generateBarcodeToken();
    const second = generateBarcodeToken();
    expect(first).toHaveLength(16);
    expect(first).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(second).not.toBe(first);
  });

  it("generates decodable PNG payloads for Code 128 and QR", async () => {
    const images = await generateBarcodeImages("AbC123_token-01");
    expect(images.code128.startsWith("data:image/png;base64,")).toBe(true);
    expect(images.qr.startsWith("data:image/png;base64,")).toBe(true);
    expect(Buffer.from(images.code128.split(",")[1], "base64").subarray(0, 8))
      .toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(Buffer.from(images.qr.split(",")[1], "base64").subarray(0, 8))
      .toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  });

  it("looks up both new tokens and legacy HOSP values", () => {
    expect(resolveBarcodeLookup("AbC123_token-01")).toEqual({
      $or: [
        { barcodeToken: "AbC123_token-01" },
        { barcode: "AbC123_token-01" },
        { legacyBarcode: "AbC123_token-01" },
      ],
    });
    expect(resolveBarcodeLookup("HOSP-ABC-123")).toEqual({
      $or: [
        { legacyBarcode: "HOSP-ABC-123" },
        { barcode: "HOSP-ABC-123" },
      ],
    });
  });
});
