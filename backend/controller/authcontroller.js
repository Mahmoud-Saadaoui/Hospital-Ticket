const User = require("../models/User");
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
const { ensurePatientProfileForUser } = require("../services/patientProfileService");
const {
  createRefreshSession,
  validateRefreshSession,
  revokeRefreshSession,
} = require("../services/refreshSessionService");
const { resolveUserRoles } = require("../services/scopeService");

const isProduction = process.env.NODE_ENV === "production";
const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

// Réponse d'erreur uniforme : title (lisible, logs) + code (stable, traduit par le frontend)
const fail = (res, status, title, code) =>
  res.status(status).json({
    status: httpStatusText.FAIL,
    data: { title, code },
  });

const userAuthData = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  roles: resolveUserRoles(user),
  specialtyIds: (user.specialtyIds || []).map(String),
  isAdmin: user.isAdmin === true || user.roles?.includes("admin"),
  isActive: user.isActive !== false,
  emailVerified: user.emailVerified !== false,
  legacyIsAdmin: user.legacyIsAdmin === true,
  patientProfileId: user.patientProfileId ? String(user.patientProfileId) : null,
});

const signAccessToken = (user) =>
  jwt.sign(
    {
      userInfo: {
        id: user._id,
        roles: userAuthData(user).roles,
        specialtyIds: userAuthData(user).specialtyIds,
        isAdmin: userAuthData(user).isAdmin,
      },
    },
    process.env.ACCESS_TOKEN_SECRET,
    { expiresIn: "15m" }
  );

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
    const { name, email, password, phone } = req.body;
    if (!name || !email || !phone || !password) {
      return fail(res, 400, "All fields are required", "ALL_FIELDS_REQUIRED");
    }
    session.startTransaction();
    const foundUser = await User.findOne({ email }).session(session).exec();
    if (foundUser) {
      await session.abortTransaction();
      return fail(res, 409, "User already exists", "USER_ALREADY_EXISTS");
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const [user] = await User.create(
      [
        {
          name,
          email,
          phone,
          password: hashedPassword,
          isAdmin: false,
          // T35: keep true until email verification exists.
          emailVerified: true,
          legacyIsAdmin: false,
          roles: ["patient"],
          specialtyIds: [],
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
    const accessToken = signAccessToken(user);
    const { token: refreshToken } = await createRefreshSession(user._id);
    res.cookie("jwt", refreshToken, cookieOptions);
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
  const { email, password } = req.body;
  if (!email || !password) {
    return fail(res, 400, "All fields are required", "ALL_FIELDS_REQUIRED");
  }
  const foundUser = await User.findOne({ email }).select("+password").exec();
  if (!foundUser) {
    return fail(res, 401, "Invalid credentials", "INVALID_CREDENTIALS");
  }
  if (foundUser.isActive === false) {
    return fail(res, 403, "Account is inactive", "ACCOUNT_INACTIVE");
  }
  const match = await bcrypt.compare(password, foundUser.password);

  if (!match) {
    return fail(res, 401, "Invalid credentials", "INVALID_CREDENTIALS");
  }

  const accessToken = signAccessToken(foundUser);
  const { token: refreshToken } = await createRefreshSession(foundUser._id);
  res.cookie("jwt", refreshToken, cookieOptions);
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
  if (!cookies?.jwt) {
    return fail(res, 401, "Unauthorized", "UNAUTHORIZED");
  }
  const refreshToken = cookies.jwt;
  try {
    const { user: foundUser } = await validateRefreshSession(refreshToken);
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
  if (!cookies?.jwt) {
    clearCsrfCookie(res);
    return res.sendStatus(204); //not content
  }
  await revokeRefreshSession(cookies.jwt, "logout");
  res.clearCookie("jwt", cookieOptions);
  clearCsrfCookie(res);
  res.json({
    status: httpStatusText.SUCCESS,
    data: {
      title: "Logout success",
    },
  });
};

const changePassword = async (req, res, next) => {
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

module.exports = {
  register,
  login,
  refresh,
  logout,
  changePassword,
};
