const crypto = require("node:crypto");
const bwipjs = require("bwip-js");
const { parseAppOrigins } = require("../config/env");

const DATA_URI_PREFIX = "data:image/png;base64,";
const BARCODE_FORMATS = ["qr", "code128"];
const BWIP_IDS = { qr: "qrcode", code128: "code128" };

const generateBarcodeToken = () =>
  crypto.randomBytes(12).toString("base64url");

// T55: the public, read-only ticket page for one token (<APP_ORIGIN>/t/<token>).
// Without a configured origin the bare token is kept.
const publicTicketUrl = (token) => {
  const [origin] = parseAppOrigins(process.env) || [];
  return origin ? `${origin}/t/${encodeURIComponent(token)}` : token;
};

// PNG bytes for one format, generated on demand from the token (never stored).
// The QR carries the public ticket URL; Code 128 keeps the bare token.
const generateBarcodePng = (token, format) => {
  const bcid = BWIP_IDS[format];
  if (!bcid) throw new Error(`Unknown barcode format: ${format}`);
  return bwipjs.toBuffer({
    bcid,
    text: format === "qr" ? publicTicketUrl(token) : token,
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

// A scan gives either the bare token (Code 128, typed) or the QR's public
// ticket URL; both resolve to the same token.
const TICKET_URL_PATTERN = /^https?:\/\/[^/\s]+\/t\/([A-Za-z0-9_-]+)\/?(?:[?#]\S*)?$/i;

const extractBarcodeToken = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return TICKET_URL_PATTERN.exec(trimmed)?.[1] || trimmed;
};

const resolveBarcodeLookup = (value) => ({
  barcodeToken: extractBarcodeToken(value),
});

module.exports = {
  DATA_URI_PREFIX,
  BARCODE_FORMATS,
  generateBarcodeToken,
  generateBarcodePng,
  generateBarcodeImages,
  publicTicketUrl,
  extractBarcodeToken,
  resolveBarcodeLookup,
};
