const DEFAULT_ERROR_MESSAGE = "Une erreur est survenue.";

export const ERROR_CODE_KEYS = {
  ALL_FIELDS_REQUIRED: "errors.allFieldsRequired",
  SPECIALTY_NOT_ALLOWED: "errors.specialtyNotAllowed",
  DOCTOR_NOT_FOUND: "errors.doctorNotFound",
  NO_PHOTO: "errors.noPhoto",
  NO_SPECIALTIES: "errors.noSpecialties",
  VALIDATION_ERROR: "errors.invalidRequest",
  INVALID_CREDENTIALS: "errors.invalidCredentials",
  UNAUTHORIZED: "errors.unauthorized",
  FORBIDDEN: "errors.forbidden",
  USER_ALREADY_EXISTS: "errors.userAlreadyExists",
  NO_USERS: "errors.noUsers",
  USER_NOT_FOUND: "errors.userNotFound",
  DOCTOR_EMAIL_EXISTS: "errors.doctorEmailExists",
  DOCTOR_PHONE_EXISTS: "errors.doctorPhoneExists",
  PHONE_IN_USE: "errors.phoneInUse",
  INVALID_PHONE: "errors.invalidPhone",
  PATIENT_ALREADY_HAS_TICKET: "appointment.alreadyBooked",
  SLOT_BOOKED: "appointment.booked",
  SLOT_NOT_AVAILABLE: "errors.slotNotAvailable",
  INVALID_DOCTOR_ID: "errors.invalidRequest",
  INVALID_ID: "errors.invalidRequest",
  INVALID_APPOINTMENT_DATE: "errors.invalidAppointmentDate",
  APPOINTMENT_DATE_IN_PAST: "errors.appointmentDateInPast",
  NO_APPOINTMENTS: "errors.noAppointments",
  APPOINTMENT_NOT_FOUND: "errors.appointmentNotFound",
  CANNOT_CANCEL_APPOINTMENT: "errors.cannotCancelAppointment",
  CANCELLATION_CUTOFF_PASSED: "errors.cancellationCutoffPassed",
  MALFORMED_JSON: "errors.malformedJson",
  INVALID_FILE_FORMAT: "errors.invalidFileFormat",
  REQUEST_TOO_LARGE: "errors.tooLarge",
  RATE_LIMITED: "errors.tooManyRequests",
  NOT_FOUND: "errors.notFound",
  CONFLICT: "errors.conflict",
  INTERNAL_SERVER_ERROR: "errors.generic",
  CONTACT_ALREADY_EXISTS: "errors.contactAlreadyExists",
  CSRF_FAILED: "errors.csrfFailed",
  SERVICE_UNAVAILABLE: "errors.serviceUnavailable",
  SPECIALTY_NOT_FOUND: "errors.specialtyNotFound",
  SPECIALTY_KEY_EXISTS: "errors.specialtyKeyExists",
  SPECIALTY_REQUIRED_TRANSLATION: "errors.specialtyRequiredTranslation",
  SPECIALTY_REQUIRED: "errors.specialtyRequired",
  SPECIALTY_IN_USE: "errors.specialtyInUse",
  SPECIALTY_INACTIVE: "errors.specialtyInactive",
  DOCTOR_SUSPENDED: "errors.doctorSuspended",
  DOCTOR_ALREADY_SUSPENDED: "errors.doctorAlreadySuspended",
  DOCTOR_HAS_HISTORY: "errors.doctorHasHistory",
  SCOPE_REQUIRED: "errors.scopeRequired",
  SPECIALTY_OUT_OF_SCOPE: "errors.specialtyOutOfScope",
  DOCTOR_OUT_OF_SCOPE: "errors.doctorOutOfScope",
  PATIENT_NOT_FOUND: "errors.patientNotFound",
  PATIENT_PROFILE_NOT_ALLOWED: "errors.patientProfileNotAllowed",
  ACCOUNT_INACTIVE: "errors.accountInactive",
  STAFF_EMAIL_EXISTS: "errors.staffEmailExists",
  USERNAME_EXISTS: "errors.usernameExists",
  INVALID_USERNAME: "errors.invalidUsername",
  WEAK_PASSWORD: "errors.weakPassword",
  STAFF_NOT_FOUND: "errors.staffNotFound",
  PASSWORD_NOT_SET: "errors.passwordNotSet",
  CURRENT_PASSWORD_INVALID: "errors.currentPasswordInvalid",
  PASSWORD_MANAGED_BY_ADMIN: "errors.passwordManagedByAdmin",
  LAST_ADMIN: "errors.lastAdmin",
  INVALID_TIMEZONE: "errors.invalidTimezone",
  TIMEZONE_LOCKED: "errors.timezoneLocked",
  LOGO_UPLOAD_FAILED: "errors.logoUploadFailed",
  CLOSURE_EXISTS: "errors.closureExists",
  CLOSURE_NOT_FOUND: "errors.closureNotFound",
  SCHEDULE_OUTSIDE_CLINIC_HOURS: "errors.scheduleOutsideClinicHours",
  SCHEDULE_OVERLAP: "errors.scheduleOverlap",
  ABSENCE_NOT_FOUND: "errors.absenceNotFound",
  CANNOT_TARGET_SELF: "errors.cannotTargetSelf",
  ADMIN_NOT_FOUND: "errors.adminNotFound",
  INVALID_STATUS_TRANSITION: "errors.invalidStatusTransition",
  INVALID_BARCODE: "errors.invalidBarcode",
  WRONG_DEPARTMENT: "errors.wrongDepartment",
  CHECK_IN_NOT_ALLOWED: "errors.checkInNotAllowed",
  ALREADY_COMPLETED: "errors.alreadyCompleted",
  ALREADY_CANCELLED: "errors.alreadyCancelled",
  ALREADY_NO_SHOW: "errors.alreadyNoShow",
  NO_EMAIL_ON_FILE: "errors.noEmailOnFile",
  EMAIL_SEND_FAILED: "errors.emailSendFailed",
  NOTIFICATION_NOT_FOUND: "errors.notificationNotFound",
  NOTIFICATION_NOT_RESENDABLE: "errors.notificationNotResendable",
  COMPLETION_NOT_ALLOWED: "errors.completionNotAllowed",
  FOLLOW_UP_REQUIRED_DATA: "errors.followUpRequiredData",
  FOLLOW_UP_SLOT_BOOKED: "errors.followUpSlotBooked",
  EMAIL_NOT_VERIFIED: "errors.emailNotVerified",
  EMAIL_TOKEN_INVALID: "errors.emailTokenInvalid",
  RESET_TOKEN_INVALID: "errors.resetTokenInvalid",
  INVITE_INVALID: "errors.inviteInvalid",
  CLAIM_CONFLICT: "errors.claimConflict",
  GOOGLE_LOGIN_DISABLED: "errors.googleLoginDisabled",
  GOOGLE_TOKEN_INVALID: "errors.googleTokenInvalid",
  GOOGLE_LOGIN_NOT_ALLOWED: "errors.googleLoginNotAllowed",
  ACCOUNT_LINK_REQUIRED: "errors.accountLinkRequired",
  CONSENT_REQUIRED: "errors.consentRequired",
  POLICY_VERSION_CHANGED: "errors.policyVersionChanged",
  REAUTH_REQUIRED: "errors.reauthRequired",
};

// Filet de sécurité pour les erreurs sans code (middlewares, rate limiter, multer...)
export const STATUS_ERROR_KEYS = {
  400: "errors.invalidRequest",
  401: "errors.unauthorized",
  403: "errors.forbidden",
  404: "errors.notFound",
  409: "errors.conflict",
  413: "errors.tooLarge",
  429: "errors.tooManyRequests",
};

const getApiError = (error, fallbackMessage = DEFAULT_ERROR_MESSAGE) => {
  const response = error?.response;
  const payload = response?.data;
  const status = response?.status ?? null;
  const fieldErrors = payload?.data?.errors ?? null;
  const title = payload?.data?.title;
  const code = payload?.data?.code ?? null;

  const message =
    title ||
    payload?.data?.message ||
    payload?.message ||
    (error?.request ? "Le serveur est inaccessible." : null) ||
    error?.message ||
    fallbackMessage;

  const isNetworkError = !response && Boolean(error?.request);

  return {
    status,
    responseStatus: payload?.status ?? null,
    title,
    code,
    message,
    translationKey:
      ERROR_CODE_KEYS[code] ||
      STATUS_ERROR_KEYS[status] ||
      (isNetworkError ? "errors.network" : null),
    fieldErrors,
    isNetworkError,
  };
};

export const getApiErrorMessage = (
  error,
  fallbackMessage = DEFAULT_ERROR_MESSAGE,
  translate
) => {
  const apiError = getApiError(error, fallbackMessage);

  if (translate && apiError.translationKey) {
    return translate(apiError.translationKey, { defaultValue: apiError.message });
  }

  return apiError.message;
};

// Message for a bare error code, such as a per-item code of a bulk result.
export const getErrorCodeMessage = (code, translate, fallbackKey = "errors.generic") =>
  translate(ERROR_CODE_KEYS[code] || fallbackKey);

export const getApiErrorStatus = (error) => error?.response?.status ?? null;

export default getApiError;
