const User = require("../models/User");
const bcrypt = require("bcrypt");
const path = require("path");
const {
  cloudinaryUploadImg,
  cloudinaryDeleteImg,
} = require("../utils/cloudinary");
const fs = require("fs");
const httpStatusText = require("../utils/httpStatusText");
const { fail } = require("../utils/apiError");
const mongoose = require("mongoose");
const {
  ContactConflictError,
  syncOwnerContacts,
} = require("../services/contactRegistryService");
const staffService = require("../services/staffService");
const { deactivateUser } = require("../services/userService");
const {
  createPatientProfile,
  searchPatientProfiles,
  checkDuplicatePatientProfiles,
} = require("../services/patientProfileService");

const handleStaffError = (error, res, next) => {
  const statusByCode = {
    STAFF_EMAIL_EXISTS: 409,
    WEAK_PASSWORD: 400,
    SCOPE_REQUIRED: 400,
    SPECIALTY_NOT_FOUND: 404,
    STAFF_NOT_FOUND: 404,
    STAFF_INACTIVE: 403,
    ROLE_INVALID: 400,
    VALIDATION_ERROR: 400,
  };
  if (statusByCode[error.code]) {
    return fail(res, statusByCode[error.code], error.message, error.code);
  }
  return next(error);
};

/**
 *
 * @desc Get All User
 * @rout /users/
 * @method GET
 * @access private (only admin)
 */
const getAllUsers = async (req, res) => {
  const user = await User.find().select(
    "-password -passwordResetCode -passwordResetExpires -passwordResetVerified"
  );
  if (!user.length) {
    return fail(res, 404, "No users found", "NO_USERS");
  }
  res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: {
      user,
    },
  });
};

/**
 *
 * @desc Get User By Id
 * @rout /users/:id
 * @method GET
 * @access private (only admin)
 */
const getUser = async (req, res) => {
  const user = await User.findById(req.params.id).select(
    "-password -passwordResetCode -passwordResetExpires -passwordResetVerified"
  );
  if (!user) {
    return fail(res, 404, "User not found", "USER_NOT_FOUND");
  }
  res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: {
      user,
    },
  });
};

/**
 *
 * @desc Update User
 * @rout /users/:id
 * @method Put
 * @access private (only owner)
 */
const updateUser = async (req, res) => {
  const session = await mongoose.startSession();
  const userId = req.userId;
  const { email } = req.body;
  try {
    session.startTransaction();
    const user = await User.findById(req.params.id).session(session);
    if (!user) {
      await session.abortTransaction();
      return fail(res, 404, "User not found", "USER_NOT_FOUND");
    }
    if (user._id.toString() !== userId) {
      await session.abortTransaction();
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    const checkEmail = await User.findOne({
      email,
      _id: { $ne: req.params.id },
    })
      .session(session)
      .exec();
    if (checkEmail) {
      await session.abortTransaction();
      return fail(res, 409, "User already exists", "USER_ALREADY_EXISTS");
    }

    const hashedPassword = await bcrypt.hash(req.body.password, 10);
    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          name: req.body.name,
          email: req.body.email,
          password: hashedPassword,
          phone: req.body.phone,
        },
      },
      { new: true, runValidators: true, session }
    )
      .select("-password")
      .lean();
    await syncOwnerContacts({
      ownerType: "User",
      ownerId: user._id,
      email: updatedUser.email,
      phone: updatedUser.phone,
      session,
    });
    await session.commitTransaction();
    res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: {
        updatedUser,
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
    throw error;
  } finally {
    await session.endSession();
  }
};

/**
 *
 * @desc Delete User
 * @rout /users/:id
 * @method Delete
 * @access private (only adsmin)
 */
const deleteUser = async (req, res) => {
  const user = await deactivateUser(req.params.id);
  res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: {
      user,
      deactivated: true,
    },
  });
};

/**
 *
 * @desc Upload User image
 * @rout /users//upload-user-image
 * @method POST
 * @access private (owner of Acount)
 */

const profilePhotoUpload = async (req, res) => {
  if (!req.file) {
    return fail(res, 400, "Send the Photo", "NO_PHOTO");
  }
  //GET img path
  const imagepath = path.join(__dirname, `../images/${req.file.filename}`);

  try {
    const uploadToCloudinary = await cloudinaryUploadImg(imagepath);
    const user = await User.findById(req.userId);
    if (!user) {
      return fail(res, 401, "Unauthorized", "UNAUTHORIZED");
    }

    if (user.profilePhoto.publicId !== null) {
      await cloudinaryDeleteImg(user.profilePhoto.publicId);
    }

    user.profilePhoto = {
      url: uploadToCloudinary.secure_url,
      publicId: uploadToCloudinary.public_id,
    };
    await user.save();

    return res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: {
        profilePhoto: {
          url: uploadToCloudinary.secure_url,
          publicId: uploadToCloudinary.public_id,
        },
      },
    });
  } finally {
    if (fs.existsSync(imagepath)) {
      try {
        fs.unlinkSync(imagepath);
      } catch (cleanupError) {
        console.error("Temporary user image cleanup failed:", cleanupError);
      }
    }
  }
};

const createStaff = async (req, res, next) => {
  try {
    if (!req.roles?.includes("admin")) {
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    const staff = await staffService.createStaff({
      ...req.body,
      createdByUserId: req.userId,
    });
    return res.status(201).json({
      status: httpStatusText.SUCCESS,
      data: { staff },
    });
  } catch (error) {
    return handleStaffError(error, res, next);
  }
};

const getStaff = async (req, res, next) => {
  try {
    if (!req.roles?.includes("admin")) {
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    const staff = await staffService.listStaff();
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { staff },
    });
  } catch (error) {
    return handleStaffError(error, res, next);
  }
};

const updateStaff = async (req, res, next) => {
  try {
    if (!req.roles?.includes("admin")) {
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    const staff = await staffService.updateStaff(req.params.id, req.body);
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { staff },
    });
  } catch (error) {
    return handleStaffError(error, res, next);
  }
};

const setStaffActive = (isActive) => async (req, res, next) => {
  try {
    if (!req.roles?.includes("admin")) {
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    const staff = await staffService.setStaffActive(req.params.id, isActive);
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { staff },
    });
  } catch (error) {
    return handleStaffError(error, res, next);
  }
};

const setStaffPassword = async (req, res, next) => {
  try {
    if (!req.roles?.includes("admin")) {
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    const staff = await staffService.setStaffPassword(
      req.params.id,
      req.body.newPassword
    );
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { staff },
    });
  } catch (error) {
    return handleStaffError(error, res, next);
  }
};

const createPatientProfileController = async (req, res, next) => {
  try {
    if (!req.roles?.includes("admin") && !req.roles?.includes("staff")) {
      return fail(res, 403, "Forbidden", "FORBIDDEN");
    }
    const result = await createPatientProfile({
      ...req.body,
      source: "walk_in",
    });
    return res.status(201).json({
      status: httpStatusText.SUCCESS,
      data: {
        patientProfile: result.profile,
        possibleDuplicates: result.possibleDuplicates,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc Search patient profiles by name or phone (max 20, masked phone)
 * @rout GET /users/patient-profiles?q=
 * @access private (admin, staff; staff limited to profiles seen in scope)
 */
const searchPatientProfilesController = async (req, res) => {
  const profiles = await searchPatientProfiles({ actor: req.user, q: req.query?.q });
  return res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: { profiles },
  });
};

/**
 * @desc Warn about existing profiles with the same phone or full name, before creation
 * @rout POST /users/patient-profiles/check-duplicates
 * @access private (admin, staff)
 */
const checkDuplicatesController = async (req, res) => {
  const { firstName, lastName, phone } = req.body || {};
  const possibleDuplicates = await checkDuplicatePatientProfiles({ firstName, lastName, phone });
  return res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: { possibleDuplicates },
  });
};

module.exports = {
  searchPatientProfilesController,
  checkDuplicatesController,
  getAllUsers,
  getUser,
  updateUser,
  deleteUser,
  profilePhotoUpload,
  createStaff,
  getStaff,
  updateStaff,
  setStaffActive,
  setStaffPassword,
  createPatientProfileController,
};
