const User = require("../models/User");
const { isPrivileged } = User;
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const httpStatusText = require("../utils/httpStatusText");
const {
  ContactConflictError,
  syncOwnerContacts,
} = require("../services/contactRegistryService");
const { clearCsrfCookie } = require("../middleware/csrfProtection");
const { changeUserPassword } = require("../services/passwordService");
const {
  assertPasswordPolicy,
  hashPassword,
} = require("../services/passwordPolicy");
const { ensurePatientProfileForUser } = require("../services/patientProfileService");
const {
  createRefreshSession,
  rotateRefreshSession,
  revokeRefreshSession,
} = require("../services/refreshSessionService");
const { resolveUserRoles } = require("../services/scopeService");
const {
  acceptAccountInvite,
  requestPasswordReset,
  resendVerificationEmail,
  resetPassword: resetPasswordWithToken,
  sendVerificationEmail,
  verifyEmailToken,
} = require("../services/authTokenService");
const { signInWithGoogle } = require("../services/googleAuthService");
const { getPrivacyPolicyVersion } = require("../services/clinicConfigService");
const { fail } = require("../utils/apiError");
const { logger } = require("../utils/logger");
const { PhoneInUseError, assertPhoneNotDoctors } = require("../services/phoneOwnershipService");
const {
  REFRESH_COOKIE,
  refreshCookieOptions,
  refreshCookieClearOptions,
} = require("../config/cookies");


const userAuthData = (user) => ({
  id: user.id,
  name: user.name,
  username: user.username || null,
  email: user.email || null,
  roles: resolveUserRoles(user),
  specialtyIds: (user.specialtyIds || []).map(String),
  allSpecialties: user.allSpecialties === true,
  isActive: user.isActive !== false,
  emailVerified: user.emailVerified !== false,
  patientProfileId: user.patientProfileId ? String(user.patientProfileId) : null,
  // T42: compared on the client with the public policy version.
  consentVersion: user.consent?.version ?? null,
});

// Only the id is trusted server-side (verifyJWT reloads the user); roles and
// specialties are informational claims for the client.
const signAccessToken = (user) =>
  jwt.sign(
    {
      userInfo: {
        id: user._id,
        roles: resolveUserRoles(user),
        specialtyIds: (user.specialtyIds || []).map(String),
      },
    },
    process.env.ACCESS_TOKEN_SECRET,
    { expiresIn: "15m" }
  );

// Rejects operator injection such as {"$gt": ""}: a present field must be a string.
const hasNonString = (body, fields) =>
  fields.some((field) => body?.[field] !== undefined && typeof body[field] !== "string");

const normalizeEmail = (value) => value.trim().toLowerCase();

// Language of the emails sent from auth flows: the client's UI language.
const LOCALES = ["fr", "en", "ar"];
const requestLocale = (req) =>
  LOCALES.includes(req.body?.locale) ? req.body.locale : req.language || "fr";

// The identifier is an email (patients) or a username (staff, admin). `email`
// stays accepted for older clients.
const loginIdentifier = (body) => {
  const raw = body?.identifier !== undefined ? body.identifier : body?.email;
  return typeof raw === "string" ? normalizeEmail(raw) : null;
};

// Compared when the account does not exist, so the response time does not
// reveal which identifiers are registered.
let dummyHashPromise;
const dummyHash = () => {
  dummyHashPromise ??= hashPassword("not-a-real-password-placeholder");
  return dummyHashPromise;
};

/**
 *
 * @desc register
 * @rout /auth/register
 * @method POST
 * @access public
 */
const register = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    if (hasNonString(req.body, ["name", "email", "phone", "password"])) {
      return fail(res, 400, "Invalid request", "VALIDATION_ERROR");
    }
    const { password } = req.body;
    const name = req.body.name?.trim();
    const phone = req.body.phone?.trim();
    const email = req.body.email ? normalizeEmail(req.body.email) : "";
    if (!name || !email || !phone || !password) {
      return fail(res, 400, "All fields are required", "ALL_FIELDS_REQUIRED");
    }
    // T42: the privacy policy must be accepted explicitly (a strict boolean).
    if (req.body.acceptPrivacy !== true) {
      return fail(res, 400, "You must accept the privacy policy", "CONSENT_REQUIRED");
    }
    try {
      assertPasswordPolicy(password, { email });
    } catch {
      return fail(res, 400, "Password does not meet the strength requirements", "WEAK_PASSWORD");
    }
    try {
      await assertPhoneNotDoctors(phone);
    } catch (error) {
      if (error instanceof PhoneInUseError) {
        return fail(res, 409, "Phone number already used by someone else", "PHONE_IN_USE");
      }
      throw error;
    }
    session.startTransaction();
    const foundUser = await User.findOne({ email }).session(session).exec();
    if (foundUser) {
      await session.abortTransaction();
      return fail(res, 409, "User already exists", "USER_ALREADY_EXISTS");
    }
    const hashedPassword = await hashPassword(password);
    const consentVersion = await getPrivacyPolicyVersion();
    const [user] = await User.create(
      [
        {
          name,
          email,
          phone,
          password: hashedPassword,
          // T35: a patient proves the address before booking.
          emailVerified: false,
          roles: ["patient"],
          specialtyIds: [],
          consent: { version: consentVersion, acceptedAt: new Date() },
        },
      ],
      { session }
    );
    const patientProfile = await ensurePatientProfileForUser(user._id, { session });
    user.patientProfileId = patientProfile._id;
    await user.save({ session });
    await syncOwnerContacts({
      ownerType: "User",
      ownerId: user._id,
      email: user.email,
      phone: user.phone,
      session,
    });
    await session.commitTransaction();
    // The account exists either way; a failed email can be resent.
    await sendVerificationEmail(user, { locale: requestLocale(req) }).catch((error) => {
      logger.error("verification email failed", { error });
    });
    const accessToken = signAccessToken(user);
    const { token: refreshToken } = await createRefreshSession(user._id);
    res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
    return res.json({
      status: httpStatusText.SUCCESS,
      data: {
        accessToken,
        ...userAuthData(user),
      },
    });
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    if (error instanceof ContactConflictError) {
      return fail(
        res,
        409,
        "Contact already exists",
        "CONTACT_ALREADY_EXISTS"
      );
    }
    // Deux inscriptions simultanées avec le même email (si l'index unique existe sur User.email)
    if (error.code === 11000) {
      return fail(res, 409, "User already exists", "USER_ALREADY_EXISTS");
    }
    return next(error);
  } finally {
    await session.endSession();
  }
};

/**
 *
 * @desc login
 * @rout /auth/login
 * @method POST
 * @access private (register users)
 */
const login = async (req, res) => {
  if (hasNonString(req.body, ["identifier", "email", "password"])) {
    return fail(res, 400, "Invalid request", "VALIDATION_ERROR");
  }
  const identifier = loginIdentifier(req.body);
  const { password } = req.body;
  if (!identifier || !password) {
    return fail(res, 400, "All fields are required", "ALL_FIELDS_REQUIRED");
  }
  // Usernames cannot contain "@", so the identifier's shape picks the field.
  // Patients log in only by email, staff and admin only by username (D1);
  // the wrong pairing looks exactly like an unknown account.
  const byEmail = identifier.includes("@");
  const candidate = await User.findOne(byEmail ? { email: identifier } : { username: identifier })
    .select("+password")
    .exec();
  const foundUser =
    candidate && isPrivileged(resolveUserRoles(candidate)) !== byEmail ? candidate : null;
  // A Google-only patient has no password: same answer and timing as unknown.
  if (!foundUser?.password) {
    await bcrypt.compare(password, await dummyHash());
    return fail(res, 401, "Invalid credentials", "INVALID_CREDENTIALS");
  }
  const match = await bcrypt.compare(password, foundUser.password);
  if (!match) {
    return fail(res, 401, "Invalid credentials", "INVALID_CREDENTIALS");
  }
  // Checked after the password so an inactive account is not revealed to a guesser.
  if (foundUser.isActive === false) {
    return fail(res, 403, "Account is inactive", "ACCOUNT_INACTIVE");
  }

  const accessToken = signAccessToken(foundUser);
  const { token: refreshToken } = await createRefreshSession(foundUser._id);
  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
  res.json({
    status: httpStatusText.SUCCESS,
    data: {
      accessToken,
      ...userAuthData(foundUser),
    },
  });
};

/**
 *
 * @desc refresh Token
 * @rout /auth/refresh
 * @method GET
 * @access private (register users)
 */

const refresh = async (req, res) => {
  const cookies = req.cookies;
  if (!cookies?.[REFRESH_COOKIE]) {
    return fail(res, 401, "Unauthorized", "UNAUTHORIZED");
  }
  const refreshToken = cookies[REFRESH_COOKIE];
  try {
    const { user: foundUser, token: nextRefreshToken } =
      await rotateRefreshSession(refreshToken);
    res.cookie(REFRESH_COOKIE, nextRefreshToken, refreshCookieOptions());
    const accessToken = signAccessToken(foundUser);
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { accessToken, ...userAuthData(foundUser) },
    });
  } catch (error) {
    if (error.code === "ACCOUNT_INACTIVE") {
      return fail(res, 403, error.message, error.code);
    }
    return fail(res, 401, "Unauthorized", "UNAUTHORIZED");
  }
};

/**
 *
 * @desc logout
 * @rout /auth/logout
 * @method POST
 * @access private (login users)
 */

const logout = async (req, res) => {
  const cookies = req.cookies;
  if (!cookies?.[REFRESH_COOKIE]) {
    clearCsrfCookie(res);
    return res.sendStatus(204); //not content
  }
  await revokeRefreshSession(cookies[REFRESH_COOKIE], "logout");
  res.clearCookie(REFRESH_COOKIE, refreshCookieClearOptions());
  clearCsrfCookie(res);
  res.json({
    status: httpStatusText.SUCCESS,
    data: {
      title: "Logout success",
    },
  });
};

// D2: an admin sets and resets staff passwords; staff cannot change their own.
const changePassword = async (req, res, next) => {
  const roles = req.roles || [];
  if (roles.includes("staff") && !roles.includes("admin")) {
    return fail(
      res,
      403,
      "Staff passwords are managed by an administrator",
      "PASSWORD_MANAGED_BY_ADMIN"
    );
  }
  try {
    const user = await changeUserPassword(
      req.userId,
      req.body.currentPassword,
      req.body.newPassword
    );
    return res.json({
      status: httpStatusText.SUCCESS,
      data: {
        user: {
          id: user._id,
          roles: user.roles,
        },
      },
    });
  } catch (error) {
    const codes = {
      PASSWORD_NOT_SET: [400, "Password is not set"],
      CURRENT_PASSWORD_INVALID: [401, "Current password is invalid"],
      WEAK_PASSWORD: [400, "Password does not meet the strength requirements"],
    };
    if (codes[error.code]) {
      const [status, title] = codes[error.code];
      return fail(res, status, title, error.code);
    }
    return next(error);
  }
};

/**
 * @desc Confirm an email address with the one-time token from the email
 * @route POST /auth/email/verify {token}
 * @access public
 */
const verifyEmail = async (req, res) => {
  if (hasNonString(req.body, ["token"]) || !req.body?.token) {
    return fail(res, 400, "Invalid or expired link", "EMAIL_TOKEN_INVALID");
  }
  const user = await verifyEmailToken({ token: req.body.token });
  if (!user) {
    return fail(res, 400, "Invalid or expired link", "EMAIL_TOKEN_INVALID");
  }
  return res.json({ status: httpStatusText.SUCCESS, data: { emailVerified: true } });
};

/**
 * @desc Send a new verification email. The response never reveals whether
 *       the address exists, is verified, or hit the cooldown.
 * @route POST /auth/email/resend {email}
 * @access public
 */
const resendEmailVerification = async (req, res) => {
  if (hasNonString(req.body, ["email"])) {
    return fail(res, 400, "Invalid request", "VALIDATION_ERROR");
  }
  await resendVerificationEmail({ email: req.body?.email, locale: requestLocale(req) });
  return res.json({
    status: httpStatusText.SUCCESS,
    data: { title: "If this address needs verification, an email has been sent" },
  });
};

/**
 * @desc Email a password reset link to a patient or an admin. The response
 *       is the same for unknown, staff, inactive, or rate-limited accounts,
 *       and it is sent before the lookup so its timing reveals nothing.
 * @route POST /auth/password/forgot {identifier, locale}
 * @access public
 */
const forgotPassword = async (req, res) => {
  if (hasNonString(req.body, ["identifier", "email", "locale"])) {
    return fail(res, 400, "Invalid request", "VALIDATION_ERROR");
  }
  const identifier = req.body?.identifier ?? req.body?.email;
  const locale = requestLocale(req);
  res.json({
    status: httpStatusText.SUCCESS,
    data: { title: "If this account can reset its password, an email has been sent" },
  });
  return requestPasswordReset({ identifier, locale }).catch((error) => {
    logger.error("password reset request failed", { error });
  });
};

/**
 * @desc Set a new password with the one-time token from the email. Revokes
 *       every session of the account.
 * @route POST /auth/password/reset {token, password}
 * @access public
 */
const resetPassword = async (req, res, next) => {
  if (hasNonString(req.body, ["token", "password"]) || !req.body?.token) {
    return fail(res, 400, "Invalid or expired link", "RESET_TOKEN_INVALID");
  }
  try {
    await resetPasswordWithToken({ token: req.body.token, password: req.body.password });
    return res.json({ status: httpStatusText.SUCCESS, data: { passwordReset: true } });
  } catch (error) {
    if (error.code === "RESET_TOKEN_INVALID") {
      return fail(res, 400, "Invalid or expired link", error.code);
    }
    if (error.code === "WEAK_PASSWORD") {
      return fail(res, 400, "Password does not meet the strength requirements", error.code);
    }
    return next(error);
  }
};

const INVITE_ERRORS = {
  INVITE_INVALID: [400, "Invalid or expired invitation"],
  USER_ALREADY_EXISTS: [409, "User already exists"],
  CONSENT_REQUIRED: [400, "You must accept the privacy policy"],
  WEAK_PASSWORD: [400, "Password does not meet the strength requirements"],
};

/**
 * @desc Activate the account offered in a walk-in ticket email (T56). The
 *       account takes over the walk-in profile itself; the patient then logs in.
 * @route POST /auth/invite/accept {token, password, acceptPrivacy}
 * @access public
 */
const acceptInvite = async (req, res, next) => {
  if (hasNonString(req.body, ["token", "password"]) || !req.body?.token) {
    return fail(res, 400, "Invalid or expired invitation", "INVITE_INVALID");
  }
  try {
    await acceptAccountInvite({
      token: req.body.token,
      password: req.body.password,
      acceptPrivacy: req.body.acceptPrivacy === true,
    });
    return res.status(201).json({ status: httpStatusText.SUCCESS, data: { accepted: true } });
  } catch (error) {
    if (INVITE_ERRORS[error.code]) {
      const [status, title] = INVITE_ERRORS[error.code];
      return fail(res, status, title, error.code);
    }
    if (error instanceof ContactConflictError) {
      return fail(res, 409, "Contact already exists", "CONTACT_ALREADY_EXISTS");
    }
    return next(error);
  }
};

const GOOGLE_ERRORS = {
  GOOGLE_LOGIN_DISABLED: [503, "Google login is not available"],
  GOOGLE_TOKEN_INVALID: [401, "Invalid Google credential"],
  GOOGLE_LOGIN_NOT_ALLOWED: [403, "This account cannot sign in with Google"],
  ACCOUNT_LINK_REQUIRED: [409, "Verify this email before using Google"],
  ACCOUNT_INACTIVE: [403, "Account is inactive"],
  CONSENT_REQUIRED: [400, "You must accept the privacy policy"],
};

/**
 * @desc Sign in or sign up a patient with a Google ID token (T37). Staff and
 *       admin accounts are refused.
 * @route POST /auth/google {credential}
 * @access public
 */
const googleLogin = async (req, res, next) => {
  if (hasNonString(req.body, ["credential"])) {
    return fail(res, 400, "Invalid request", "VALIDATION_ERROR");
  }
  try {
    const { user, created } = await signInWithGoogle({
      credential: req.body?.credential,
      // T42: required only when this sign-in creates the account.
      acceptPrivacy: req.body?.acceptPrivacy === true,
    });
    const accessToken = signAccessToken(user);
    const { token: refreshToken } = await createRefreshSession(user._id);
    res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions());
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { accessToken, created, ...userAuthData(user) },
    });
  } catch (error) {
    if (GOOGLE_ERRORS[error.code]) {
      const [status, title] = GOOGLE_ERRORS[error.code];
      return fail(res, status, title, error.code);
    }
    if (error instanceof ContactConflictError) {
      return fail(res, 409, "Contact already exists", "CONTACT_ALREADY_EXISTS");
    }
    return next(error);
  }
};

module.exports = {
  acceptInvite,
  googleLogin,
  forgotPassword,
  resetPassword,
  loginIdentifier,
  verifyEmail,
  resendEmailVerification,
  register,
  login,
  refresh,
  logout,
  changePassword,
};
