const crypto = require("node:crypto");
const bwipjs = require("bwip-js");

const DATA_URI_PREFIX = "data:image/png;base64,";

const generateBarcodeToken = () =>
  crypto.randomBytes(12).toString("base64url");

const generateImage = async (text, bcid) => {
  const png = await bwipjs.toBuffer({
    bcid,
    text,
    scale: 3,
    height: bcid === "qrcode" ? 5 : 10,
    includetext: bcid !== "qrcode",
  });
  return `${DATA_URI_PREFIX}${png.toString("base64")}`;
};

const generateBarcodeImages = async (text) => ({
  code128: await generateImage(text, "code128"),
  qr: await generateImage(text, "qrcode"),
});

const resolveBarcodeLookup = (value) => {
  if (typeof value !== "string" || !value.trim()) {
    return { $or: [] };
  }
  const barcode = value.trim();
  if (barcode.startsWith("HOSP-")) {
    return {
      $or: [{ legacyBarcode: barcode }, { barcode }],
    };
  }
  return {
    $or: [
      { barcodeToken: barcode },
      { barcode },
      { legacyBarcode: barcode },
    ],
  };
};

module.exports = {
  DATA_URI_PREFIX,
  generateBarcodeToken,
  generateBarcodeImages,
  resolveBarcodeLookup,
};
