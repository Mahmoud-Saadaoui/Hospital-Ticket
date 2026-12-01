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
          emailVerified: true,
          legacyIsAdmin: false,
        },
      ],
      { session }
    );
    await syncOwnerContacts({
      ownerType: "User",
      ownerId: user._id,
      email: user.email,
      phone: user.phone,
      session,
    });
    await session.commitTransaction();
    const accessToken = jwt.sign(
      {
        userInfo: {
          id: user._id,
          isAdmin: user.isAdmin,
        },
      },
      process.env.ACCESS_TOKEN_SECRET,
      { expiresIn: "15m" }
    );
    const refreshToken = jwt.sign(
      {
        userInfo: {
          id: user._id,
          isAdmin: user.isAdmin,
        },
      },
      process.env.REFRESH_TOKEN_SECRET,
      { expiresIn: "7d" }
    );
    res.cookie("jwt", refreshToken, cookieOptions);
    return res.json({
      status: httpStatusText.SUCCESS,
      data: {
        accessToken,
        id: user.id,
        name: user.name,
        email: user.email,
        isAdmin: user.isAdmin,
        emailVerified: user.emailVerified !== false,
        legacyIsAdmin: user.legacyIsAdmin === true,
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
  const match = await bcrypt.compare(password, foundUser.password);

  if (!match) {
    return fail(res, 401, "Invalid credentials", "INVALID_CREDENTIALS");
  }

  const accessToken = jwt.sign(
    {
      userInfo: {
        id: foundUser._id,
        isAdmin: foundUser.isAdmin,
      },
    },
    process.env.ACCESS_TOKEN_SECRET,
    { expiresIn: "15m" }
  );
  const refreshToken = jwt.sign(
    {
      userInfo: {
        id: foundUser._id,
        isAdmin: foundUser.isAdmin,
      },
    },
    process.env.REFRESH_TOKEN_SECRET,
    { expiresIn: "7d" }
  );
  res.cookie("jwt", refreshToken, cookieOptions);
  res.json({
    status: httpStatusText.SUCCESS,
    data: {
      accessToken,
      id: foundUser.id,
      name: foundUser.name,
      email: foundUser.email,
      isAdmin: foundUser.isAdmin,
      emailVerified: foundUser.emailVerified !== false,
      legacyIsAdmin: foundUser.legacyIsAdmin === true,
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
  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);
  } catch {
    return fail(res, 403, "Forbidden", "FORBIDDEN");
  }

  if (!decoded?.userInfo?.id) {
    return fail(res, 403, "Forbidden", "FORBIDDEN");
  }

  const foundUser = await User.findById(decoded.userInfo.id).exec();
  if (!foundUser) {
    return fail(res, 401, "Unauthorized", "UNAUTHORIZED");
  }

  const accessToken = jwt.sign(
    {
      userInfo: {
        id: foundUser._id,
        isAdmin: foundUser.isAdmin,
      },
    },
    process.env.ACCESS_TOKEN_SECRET,
    { expiresIn: "15m" }
  );
  return res.json({
    status: httpStatusText.SUCCESS,
    data: {
      accessToken,
    },
  });
};

/**
 *
 * @desc logout
 * @rout /auth/logout
 * @method POST
 * @access private (login users)
 */

const logout = (req, res) => {
  const cookies = req.cookies;
  if (!cookies?.jwt) {
    clearCsrfCookie(res);
    return res.sendStatus(204); //not content
  }
  res.clearCookie("jwt", cookieOptions);
  clearCsrfCookie(res);
  res.json({
    status: httpStatusText.SUCCESS,
    data: {
      title: "Logout success",
    },
  });
};

module.exports = {
  register,
  login,
  refresh,
  logout,
};
