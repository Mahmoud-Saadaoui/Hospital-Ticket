const ContactRegistry = require("../models/ContactRegistry");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const {
  buildNormalizedContactFields,
} = require("./identityService");

class ContactConflictError extends Error {
  constructor(kind, value) {
    super(`${kind} contact is already registered`);
    this.name = "ContactConflictError";
    this.code = "CONTACT_ALREADY_EXISTS";
    this.contactKind = kind;
    this.normalizedValue = value;
  }
}

const contactEntries = ({
  ownerType,
  ownerId,
  email,
  phone,
  includePhone = ownerType !== "User",
}) => {
  const normalized = buildNormalizedContactFields({ email, phone });
  const entries = [];

  if (normalized.emailNormalized) {
    entries.push({
      kind: "email",
      normalizedValue: normalized.emailNormalized,
      ownerType,
      ownerId,
      verified: false,
    });
  }

  if (includePhone && normalized.phoneNormalized) {
    entries.push({
      kind: "phone",
      normalizedValue: normalized.phoneNormalized,
      ownerType,
      ownerId,
      verified: false,
    });
  }

  return entries;
};

const ownerFilter = ({ ownerType, ownerId }) => ({
  ownerType,
  ownerId,
});

const findLegacyConflict = async ({ entry, ownerType, ownerId, session }) => {
  const ownerIsSame = (candidateType, candidateId) =>
    candidateType === ownerType && String(candidateId) === String(ownerId);

  if (entry.ownerType === "User" && entry.kind === "email") {
    const doctor = await Doctor.findOne({
      $or: [
        { emailNormalized: entry.normalizedValue },
        { email: entry.normalizedValue },
      ],
    })
      .select("_id")
      .session(session);
    if (doctor && !ownerIsSame("Doctor", doctor._id)) return doctor;
  }

  if ((entry.ownerType === "Doctor" || entry.ownerType === "Staff") &&
      entry.kind === "email") {
    const user = await User.findOne({
      $or: [
        { emailNormalized: entry.normalizedValue },
        { email: entry.normalizedValue },
      ],
    })
      .select("_id")
      .session(session);
    if (user && !ownerIsSame("User", user._id)) return user;
  }

  if (entry.ownerType === "Doctor" && entry.kind === "phone") {
    const doctor = await Doctor.findOne({
      $or: [
        { phoneNormalized: entry.normalizedValue },
        { phone: entry.normalizedValue },
      ],
    })
      .select("_id")
      .session(session);
    if (doctor && !ownerIsSame("Doctor", doctor._id)) return doctor;
  }

  return null;
};

const syncOwnerContacts = async ({
  ownerType,
  ownerId,
  email,
  phone,
  includePhone = ownerType !== "User",
  session,
}) => {
  if (!session) {
    throw new Error("Contact registry synchronization requires a transaction");
  }

  const entries = contactEntries({
    ownerType,
    ownerId,
    email,
    phone,
    includePhone,
  });

  for (const entry of entries) {
    const registryConflict = await ContactRegistry.findOne({
      kind: entry.kind,
      normalizedValue: entry.normalizedValue,
      $or: [
        { ownerType: { $ne: ownerType } },
        { ownerId: { $ne: ownerId } },
      ],
    })
      .select("ownerType ownerId")
      .session(session);

    if (registryConflict) {
      throw new ContactConflictError(entry.kind, entry.normalizedValue);
    }

    const legacyConflict = await findLegacyConflict({
      entry,
      ownerType,
      ownerId,
      session,
    });
    if (legacyConflict) {
      throw new ContactConflictError(entry.kind, entry.normalizedValue);
    }

    try {
      await ContactRegistry.updateOne(
        {
          kind: entry.kind,
          normalizedValue: entry.normalizedValue,
        },
        { $set: entry },
        { upsert: true, session }
      );
    } catch (error) {
      if (error?.code === 11000) {
        throw new ContactConflictError(entry.kind, entry.normalizedValue);
      }
      throw error;
    }
  }

  const desiredKeys = new Set(
    entries.map((entry) => `${entry.kind}:${entry.normalizedValue}`)
  );
  const existingOwnerEntries = await ContactRegistry.find(
    ownerFilter({ ownerType, ownerId })
  )
    .select("_id kind normalizedValue")
    .session(session);

  const staleIds = existingOwnerEntries
    .filter(
      (entry) =>
        !desiredKeys.has(`${entry.kind}:${entry.normalizedValue}`)
    )
    .map((entry) => entry._id);

  if (staleIds.length) {
    await ContactRegistry.deleteMany(
      { _id: { $in: staleIds } },
      { session }
    );
  }
};

module.exports = {
  ContactConflictError,
  contactEntries,
  syncOwnerContacts,
};
