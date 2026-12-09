const crypto = require("node:crypto");
const bwipjs = require("bwip-js");

const DATA_URI_PREFIX = "data:image/png;base64,";
const BARCODE_FORMATS = ["qr", "code128"];
const BWIP_IDS = { qr: "qrcode", code128: "code128" };

const generateBarcodeToken = () =>
  crypto.randomBytes(12).toString("base64url");

// PNG bytes for one format, generated on demand from the token (never stored).
const generateBarcodePng = (token, format) => {
  const bcid = BWIP_IDS[format];
  if (!bcid) throw new Error(`Unknown barcode format: ${format}`);
  return bwipjs.toBuffer({
    bcid,
    text: token,
    scale: 3,
    height: format === "qr" ? 5 : 10,
    includetext: format !== "qr",
  });
};

const generateBarcodeImages = async (token) => {
  const [qr, code128] = await Promise.all(
    BARCODE_FORMATS.map((format) => generateBarcodePng(token, format))
  );
  return {
    qr: `${DATA_URI_PREFIX}${qr.toString("base64")}`,
    code128: `${DATA_URI_PREFIX}${code128.toString("base64")}`,
  };
};

const resolveBarcodeLookup = (value) => ({
  barcodeToken: typeof value === "string" ? value.trim() : null,
});

module.exports = {
  DATA_URI_PREFIX,
  BARCODE_FORMATS,
  generateBarcodeToken,
  generateBarcodePng,
  generateBarcodeImages,
  resolveBarcodeLookup,
};
