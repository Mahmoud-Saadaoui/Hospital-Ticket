const {
  normalizeEmail,
  normalizePhone,
} = require("../utils/normalizePhone");

const DEFAULT_PHONE_COUNTRY = "TN";

const hasOwn = (object, key) =>
  object !== null &&
  typeof object === "object" &&
  Object.prototype.hasOwnProperty.call(object, key);

const cleanRaw = (value) => (typeof value === "string" ? value.trim() : value);

/**
 * Calcule les champs de contact normalises pour un DOCUMENT COMPLET
 * (creation, save, validate). Retourne toujours les quatre champs.
 * Ne pas utiliser pour une mise a jour partielle : voir buildNormalizedContactUpdate.
 */
const buildNormalizedContactFields = (
  { email, phone } = {},
  country = DEFAULT_PHONE_COUNTRY
) => {
  const normalizedEmail = normalizeEmail(email);
  const normalizedPhone = normalizePhone(phone, country);

  return {
    email: normalizedEmail || cleanRaw(email),
    emailNormalized: normalizedEmail,
    phone: normalizedPhone || cleanRaw(phone),
    phoneNormalized: normalizedPhone,
  };
};

const applyNormalizedContactFields = (document, country) => {
  const fields = buildNormalizedContactFields(document, country);

  Object.assign(document, fields);
  return document;
};

/**
 * Calcule les champs normalises pour une MISE A JOUR PARTIELLE.
 * Ne retourne un champ que s'il est present dans la mise a jour :
 * modifier seulement fullName ne touche donc jamais aux champs normalises.
 */
const buildNormalizedContactUpdate = (
  fields = {},
  country = DEFAULT_PHONE_COUNTRY
) => {
  const result = {};

  if (hasOwn(fields, "email")) {
    const normalizedEmail = normalizeEmail(fields.email);
    result.emailNormalized = normalizedEmail;
    result.email = normalizedEmail || cleanRaw(fields.email);
  }

  if (hasOwn(fields, "phone")) {
    const normalizedPhone = normalizePhone(fields.phone, country);
    result.phoneNormalized = normalizedPhone;
    result.phone = normalizedPhone || cleanRaw(fields.phone);
  }

  return result;
};

/**
 * Applique la normalisation a une requete Mongoose (findOneAndUpdate,
 * updateOne, updateMany). Ignore les mises a jour en pipeline (tableau).
 */
const applyNormalizedContactUpdate = (query, country) => {
  const update = query.getUpdate();

  if (!update || Array.isArray(update)) return;

  const target = hasOwn(update, "$set") ? update.$set : update;
  const extra = buildNormalizedContactUpdate(target, country);

  if (!Object.keys(extra).length) return;

  if (hasOwn(update, "$set")) {
    query.setUpdate({ ...update, $set: { ...update.$set, ...extra } });
  } else {
    query.setUpdate({ ...update, ...extra });
  }
};

/**
 * Enregistre les hooks de normalisation sur un schema Mongoose.
 * Couvre findOneAndUpdate, updateOne et updateMany (requetes uniquement).
 */
const registerContactUpdateHooks = (schema, country) => {
  const options = { document: false, query: true };

  ["findOneAndUpdate", "updateOne", "updateMany"].forEach((hook) => {
    schema.pre(hook, options, function normalizeUpdatedContacts(next) {
      applyNormalizedContactUpdate(this, country);
      next();
    });
  });
};

module.exports = {
  DEFAULT_PHONE_COUNTRY,
  buildNormalizedContactFields,
  applyNormalizedContactFields,
  buildNormalizedContactUpdate,
  applyNormalizedContactUpdate,
  registerContactUpdateHooks,
};