const User = require("../models/User");
const httpStatusText = require("../utils/httpStatusText");
const { fail } = require("../utils/apiError");
const { REFRESH_COOKIE, refreshCookieClearOptions } = require("../config/cookies");
const staffService = require("../services/staffService");
const adminService = require("../services/adminService");
const {
  acceptPrivacyPolicy,
  deactivateUser,
  getOwnProfile,
  updateOwnProfile,
} = require("../services/userService");
const { listAuditLogs } = require("../services/auditService");
const {
  anonymizePatientProfileByAdmin,
  deleteOwnAccount,
  exportOwnData,
} = require("../services/privacyService");
const {
  listFailedDeliveries,
  resendDelivery,
} = require("../services/notificationDeliveryService");
const {
  createPatientProfile,
  searchPatientProfiles,
  checkDuplicatePatientProfiles,
  claimWalkInProfile,
  declineWalkInProfile,
  listClaimableProfiles,
} = require("../services/patientProfileService");

const handleStaffError = (error, res, next) => {
  const statusByCode = {
    STAFF_EMAIL_EXISTS: 409,
    USERNAME_EXISTS: 409,
    INVALID_USERNAME: 400,
    WEAK_PASSWORD: 400,
    SCOPE_REQUIRED: 400,
    SPECIALTY_NOT_FOUND: 404,
    STAFF_NOT_FOUND: 404,
    STAFF_INACTIVE: 403,
    ROLE_INVALID: 400,
    VALIDATION_ERROR: 400,
    ADMIN_NOT_FOUND: 404,
    USER_NOT_FOUND: 404,
    CANNOT_TARGET_SELF: 403,
    LAST_ADMIN: 409,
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
  const user = await User.find().select("-password");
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
  const user = await User.findById(req.params.id).select("-password");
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

const OWN_PROFILE_STATUS = {
  VALIDATION_ERROR: 400,
  USER_NOT_FOUND: 404,
  PHONE_IN_USE: 409,
  POLICY_VERSION_CHANGED: 409,
};

const handleOwnProfileError = (error, res, next) => {
  const status = OWN_PROFILE_STATUS[error.code];
  if (status) return fail(res, status, error.message, error.code);
  return next(error);
};

/**
 * @desc Get the caller's own profile (name, email, phone, roles)
 * @rout GET /users/me
 * @access private (any authenticated user)
 */
const getMe = async (req, res, next) => {
  try {
    const user = await getOwnProfile(req.userId);
    return res.status(200).json({ status: httpStatusText.SUCCESS, data: { user } });
  } catch (error) {
    return handleOwnProfileError(error, res, next);
  }
};

/**
 * @desc Update the caller's own name and/or phone. Nothing else.
 * @rout PATCH /users/me
 * @access private (any authenticated user)
 */
const updateMe = async (req, res, next) => {
  try {
    const user = await updateOwnProfile(req.userId, req.body);
    return res.status(200).json({ status: httpStatusText.SUCCESS, data: { user } });
  } catch (error) {
    return handleOwnProfileError(error, res, next);
  }
};

/**
 * @desc Accept the current privacy policy version (T42)
 * @rout POST /users/me/consent {version}
 * @access private (any authenticated user)
 */
const acceptConsent = async (req, res, next) => {
  try {
    const data = await acceptPrivacyPolicy(req.userId, req.body);
    return res.status(200).json({ status: httpStatusText.SUCCESS, data });
  } catch (error) {
    return handleOwnProfileError(error, res, next);
  }
};

// T43: re-authentication failures are 400, not 401, so the client does not
// mistake a wrong password for an expired session.
const PRIVACY_STATUS = {
  USER_NOT_FOUND: 404,
  PATIENT_NOT_FOUND: 404,
  FORBIDDEN: 403,
  REAUTH_REQUIRED: 400,
  CURRENT_PASSWORD_INVALID: 400,
  GOOGLE_TOKEN_INVALID: 400,
  GOOGLE_LOGIN_DISABLED: 503,
};

const handlePrivacyError = (error, res, next) => {
  const status = PRIVACY_STATUS[error.code];
  if (status) return fail(res, status, error.message, error.code);
  return next(error);
};

/**
 * @desc Download everything the clinic holds about the caller (T43)
 * @rout GET /users/me/export
 * @access private (patient)
 */
const exportMe = async (req, res, next) => {
  try {
    const data = await exportOwnData(req.userId);
    res.set("Content-Disposition", 'attachment; filename="my-data.json"');
    res.set("Cache-Control", "no-store");
    return res.status(200).json({ status: httpStatusText.SUCCESS, data });
  } catch (error) {
    return handlePrivacyError(error, res, next);
  }
};

/**
 * @desc Delete (anonymize) the caller's account after re-authentication (T43)
 * @rout DELETE /users/me {password} | {googleCredential}
 * @access private (patient)
 */
const deleteMe = async (req, res, next) => {
  try {
    const result = await deleteOwnAccount(req.userId, req.body);
    res.clearCookie(REFRESH_COOKIE, refreshCookieClearOptions());
    return res.status(200).json({ status: httpStatusText.SUCCESS, data: result });
  } catch (error) {
    return handlePrivacyError(error, res, next);
  }
};

/**
 * @desc Anonymize a patient profile and its account (T43)
 * @rout POST /users/patient-profiles/:id/anonymize
 * @access private (admin)
 */
const anonymizePatientProfile = async (req, res, next) => {
  try {
    const data = await anonymizePatientProfileByAdmin(req.params.id, { actorId: req.userId });
    return res.status(200).json({ status: httpStatusText.SUCCESS, data });
  } catch (error) {
    return handlePrivacyError(error, res, next);
  }
};

/**
 *
 * @desc Delete User
 * @rout /users/:id
 * @method Delete
 * @access private (only adsmin)
 */
const deleteUser = async (req, res, next) => {
  try {
    const user = await deactivateUser(req.params.id, { actorId: req.userId });
    return res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: {
        user,
        deactivated: true,
      },
    });
  } catch (error) {
    return handleStaffError(error, res, next);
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
    const staff = await staffService.updateStaff(req.params.id, req.body, {
      actorId: req.userId,
    });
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
    const staff = await staffService.setStaffActive(req.params.id, isActive, {
      actorId: req.userId,
    });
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
      req.body.newPassword,
      { actorId: req.userId }
    );
    return res.json({
      status: httpStatusText.SUCCESS,
      data: { staff },
    });
  } catch (error) {
    return handleStaffError(error, res, next);
  }
};

// Admin accounts (D3). Routes are already behind requireAdmin.
const adminAction = (status, run) => async (req, res, next) => {
  try {
    const admin = await run(req);
    return res.status(status).json({ status: httpStatusText.SUCCESS, data: { admin } });
  } catch (error) {
    return handleStaffError(error, res, next);
  }
};

const getAdmins = async (req, res, next) => {
  try {
    const admins = await adminService.listAdmins();
    return res.json({ status: httpStatusText.SUCCESS, data: { admins } });
  } catch (error) {
    return handleStaffError(error, res, next);
  }
};

const createAdmin = adminAction(201, (req) => {
  const { name, username, email, password } = req.body || {};
  return adminService.createAdmin({
    name,
    username,
    email,
    password,
    createdByUserId: req.userId,
  });
});

const updateAdmin = adminAction(200, (req) =>
  adminService.updateAdmin(req.params.id, { name: req.body?.name }, { actorId: req.userId })
);

const setAdminActive = (isActive) =>
  adminAction(200, (req) =>
    isActive
      ? adminService.activateAdmin(req.params.id, { actorId: req.userId })
      : adminService.deactivateAdmin(req.params.id, { actorId: req.userId })
  );

const demoteAdmin = adminAction(200, (req) =>
  adminService.demoteAdmin(req.params.id, {
    actorId: req.userId,
    specialtyIds: req.body?.specialtyIds,
  })
);

const setAdminPassword = adminAction(200, (req) =>
  adminService.setAdminPassword(req.params.id, req.body?.newPassword, {
    actorId: req.userId,
  })
);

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
  const { firstName, lastName, phone, email } = req.body || {};
  const data = await checkDuplicatePatientProfiles({ firstName, lastName, phone, email });
  return res.status(200).json({ status: httpStatusText.SUCCESS, data });
};

const CLAIM_STATUS = {
  USER_NOT_FOUND: 404,
  PATIENT_NOT_FOUND: 404,
  EMAIL_NOT_VERIFIED: 403,
  CLAIM_CONFLICT: 409,
};

const handleClaimError = (error, res, next) => {
  const status = CLAIM_STATUS[error.code];
  if (status) return fail(res, status, error.message, error.code);
  return next(error);
};

/**
 * @desc Walk-in profiles under the caller's verified email (T56): first name,
 *       last name and appointment count only
 * @rout GET /users/me/claimable-profiles
 * @access private (patient)
 */
const getClaimableProfiles = async (req, res, next) => {
  try {
    const profiles = await listClaimableProfiles(req.userId);
    return res.status(200).json({ status: httpStatusText.SUCCESS, data: { profiles } });
  } catch (error) {
    return handleClaimError(error, res, next);
  }
};

/**
 * @desc Move a walk-in profile's appointments to the caller's account (T56)
 * @rout POST /users/me/claim-walk-in {profileId}
 * @access private (patient with a verified email)
 */
const claimWalkIn = async (req, res, next) => {
  try {
    const data = await claimWalkInProfile({ userId: req.userId, profileId: req.body?.profileId });
    return res.status(200).json({ status: httpStatusText.SUCCESS, data });
  } catch (error) {
    return handleClaimError(error, res, next);
  }
};

/**
 * @desc "This is not me": the profile is not offered again (T56)
 * @rout POST /users/me/claimable-profiles/:id/decline
 * @access private (patient)
 */
const declineClaimableProfile = async (req, res, next) => {
  try {
    await declineWalkInProfile({ userId: req.userId, profileId: req.params.id });
    return res.status(200).json({ status: httpStatusText.SUCCESS, data: { declined: true } });
  } catch (error) {
    return handleClaimError(error, res, next);
  }
};

/**
 * @desc Admin audit log (accounts, specialties, doctors, clinic settings)
 * @rout GET /users/audit?actor=&action=&from=&to=&page=&limit=
 * @access private (admin only)
 */
const getAuditLog = async (req, res, next) => {
  try {
    const result = await listAuditLogs(req.query || {});
    return res.json({ status: httpStatusText.SUCCESS, data: result });
  } catch (error) {
    return handleStaffError(error, res, next);
  }
};

// T40: final email delivery failures, and an admin resend.
const DELIVERY_STATUS_BY_CODE = {
  NOTIFICATION_NOT_FOUND: 404,
  NOTIFICATION_NOT_RESENDABLE: 409,
  EMAIL_SEND_FAILED: 502,
};

const handleDeliveryError = (error, res, next) =>
  DELIVERY_STATUS_BY_CODE[error.code]
    ? fail(res, DELIVERY_STATUS_BY_CODE[error.code], error.message, error.code)
    : next(error);

/**
 * @desc Final email delivery failures (no retry left)
 * @rout GET /users/notifications/failed
 * @access admin
 */
const getFailedNotifications = async (req, res, next) => {
  try {
    const result = await listFailedDeliveries(req.query || {});
    return res.json({ status: httpStatusText.SUCCESS, data: result });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc Resend one failed email once
 * @rout POST /users/notifications/:id/resend
 * @access admin
 */
const resendNotification = async (req, res, next) => {
  try {
    const result = await resendDelivery(req.params.id);
    return res.json({ status: httpStatusText.SUCCESS, data: result });
  } catch (error) {
    return handleDeliveryError(error, res, next);
  }
};

module.exports = {
  getFailedNotifications,
  resendNotification,
  getAuditLog,
  searchPatientProfilesController,
  checkDuplicatesController,
  claimWalkIn,
  declineClaimableProfile,
  getClaimableProfiles,
  getAllUsers,
  getUser,
  getMe,
  exportMe,
  deleteMe,
  anonymizePatientProfile,
  acceptConsent,
  updateMe,
  deleteUser,
  createStaff,
  getStaff,
  updateStaff,
  setStaffActive,
  setStaffPassword,
  getAdmins,
  createAdmin,
  updateAdmin,
  setAdminActive,
  demoteAdmin,
  setAdminPassword,
  createPatientProfileController,
};
