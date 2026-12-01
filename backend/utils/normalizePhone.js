const { parsePhoneNumberFromString } = require("libphonenumber-js");

const normalizeEmail = (value) =>
  typeof value === "string" && value.trim()
    ? value.trim().toLowerCase()
    : null;

// Retourne le numéro au format E.164 (ex: +21622123456) ou null s'il est invalide.
// defaultCountry (ex: "TN") ne sert que si le numéro est saisi sans préfixe international.
const normalizePhone = (value, defaultCountry) => {
  if (typeof value !== "string") return null;

  // "00216..." -> "+216..."
  const cleaned = value.trim().replace(/^00/, "+");

  const parsed = parsePhoneNumberFromString(cleaned, defaultCountry);
  if (!parsed || !parsed.isValid()) return null;

  return parsed.number; // E.164
};

module.exports = { normalizePhone };
module.exports.normalizeEmail = normalizeEmail;
