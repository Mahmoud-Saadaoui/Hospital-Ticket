const mongoose = require("mongoose");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const AuthIdentity = require("../models/AuthIdentity");
const { isPrivileged } = User;
const { resolveUserRoles } = require("./scopeService");
const { ensurePatientProfileForUser } = require("./patientProfileService");
const { syncOwnerContacts } = require("./contactRegistryService");
const { getPrivacyPolicyVersion } = require("./clinicConfigService");

// T37: Google sign-in for patients (D6). The ID token from Google Identity
// Services is verified server-side; staff and admin can never sign in this way.

const GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"];
const MAX_NAME_LENGTH = 120;

const googleError = (code, message) => {
  const error = new Error(message);
  error.code = code;
  return error;
};

// The OAuth client ID is public (the browser needs it too); it is not a secret.
const getGoogleClientId = () => {
  const value = process.env.GOOGLE_CLIENT_ID;
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

let oauthClient = null;
// Checks the signature (Google's public keys), expiry, audience and issuer.
const defaultVerifier = async ({ credential, audience }) => {
  oauthClient ??= new OAuth2Client();
  const ticket = await oauthClient.verifyIdToken({ idToken: credential, audience });
  return ticket.getPayload();
};

let verifier = defaultVerifier;
// Tests replace the network call; pass nothing to restore the real verifier.
const setGoogleTokenVerifier = (fn) => {
  verifier = fn || defaultVerifier;
};

// Verifies the token, then checks the claims again so a verifier that skips a
// check (or a future library change) cannot let a foreign token through.
const verifyGoogleCredential = async (credential) => {
  const clientId = getGoogleClientId();
  if (!clientId) throw googleError("GOOGLE_LOGIN_DISABLED", "Google login is not configured");
  if (typeof credential !== "string" || !credential) {
    throw googleError("GOOGLE_TOKEN_INVALID", "Invalid Google credential");
  }
  let payload;
  try {
    payload = await verifier({ credential, audience: clientId });
  } catch {
    throw googleError("GOOGLE_TOKEN_INVALID", "Invalid Google credential");
  }
  const audiences = Array.isArray(payload?.aud) ? payload.aud : [payload?.aud];
  const valid =
    payload &&
    audiences.includes(clientId) &&
    GOOGLE_ISSUERS.includes(payload.iss) &&
    typeof payload.sub === "string" &&
    payload.sub.length > 0 &&
    typeof payload.email === "string" &&
    payload.email.includes("@") &&
    payload.email_verified === true;
  if (!valid) throw googleError("GOOGLE_TOKEN_INVALID", "Invalid Google credential");
  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: typeof payload.name === "string" ? payload.name.trim().slice(0, MAX_NAME_LENGTH) : "",
  };
};

const assertCanSignIn = (user) => {
  if (isPrivileged(resolveUserRoles(user))) {
    throw googleError("GOOGLE_LOGIN_NOT_ALLOWED", "This account cannot sign in with Google");
  }
  if (user.isActive === false) {
    throw googleError("ACCOUNT_INACTIVE", "Account is inactive");
  }
};

const createGooglePatient = async ({ sub, email, name }, { consentVersion }) => {
  const session = await mongoose.startSession();
  try {
    let user;
    await session.withTransaction(async () => {
      [user] = await User.create(
        [
          {
            name: name || email.split("@")[0],
            email,
            // Google confirmed the address (email_verified), so no email step.
            emailVerified: true,
            roles: ["patient"],
            specialtyIds: [],
            consent: { version: consentVersion, acceptedAt: new Date() },
          },
        ],
        { session }
      );
      const profile = await ensurePatientProfileForUser(user._id, { session });
      user.patientProfileId = profile._id;
      await user.save({ session });
      await syncOwnerContacts({
        ownerType: "User",
        ownerId: user._id,
        email: user.email,
        phone: user.phone,
        session,
      });
      await AuthIdentity.create(
        [{ provider: "google", providerUserId: sub, userId: user._id, emailAtLink: email }],
        { session }
      );
    });
    return user;
  } finally {
    await session.endSession();
  }
};

const resolveGoogleUser = async (identity, { acceptPrivacy = false } = {}) => {
  const linked = await AuthIdentity.findOne({ provider: "google", providerUserId: identity.sub });
  if (linked) {
    const user = await User.findById(linked.userId);
    if (!user) throw googleError("GOOGLE_TOKEN_INVALID", "Invalid Google credential");
    assertCanSignIn(user);
    return { user, created: false };
  }

  const existing = await User.findOne({ email: identity.email });
  if (existing) {
    assertCanSignIn(existing);
    // Linking to an unproven address would let whoever registered it first
    // take over the Google user's account (or the reverse).
    if (existing.emailVerified !== true) {
      throw googleError("ACCOUNT_LINK_REQUIRED", "Verify this email before using Google");
    }
    await AuthIdentity.create({
      provider: "google",
      providerUserId: identity.sub,
      userId: existing._id,
      emailAtLink: identity.email,
    });
    return { user: existing, created: false };
  }

  // T42: a new account needs the privacy policy accepted, as on /register.
  if (acceptPrivacy !== true) {
    throw googleError("CONSENT_REQUIRED", "You must accept the privacy policy");
  }
  const consentVersion = await getPrivacyPolicyVersion();
  return { user: await createGooglePatient(identity, { consentVersion }), created: true };
};

// Returns the user to start a session for. Throws an error with a `code`:
// GOOGLE_LOGIN_DISABLED, GOOGLE_TOKEN_INVALID, GOOGLE_LOGIN_NOT_ALLOWED,
// ACCOUNT_LINK_REQUIRED, ACCOUNT_INACTIVE, CONSENT_REQUIRED.
const signInWithGoogle = async ({ credential, acceptPrivacy = false }) => {
  const identity = await verifyGoogleCredential(credential);
  try {
    return await resolveGoogleUser(identity, { acceptPrivacy });
  } catch (error) {
    // Two first sign-ins at once: the loser finds what the winner created.
    if (error?.code === 11000) return resolveGoogleUser(identity, { acceptPrivacy });
    throw error;
  }
};

module.exports = {
  GOOGLE_ISSUERS,
  getGoogleClientId,
  setGoogleTokenVerifier,
  signInWithGoogle,
  verifyGoogleCredential,
};
