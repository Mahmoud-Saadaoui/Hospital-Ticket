// Defaults only (D8). The real clinic timezone comes from GET /clinic/public
// (hooks/useClinic.js) and is applied with setClinicTimeZone (utils/date.js).
export const DEFAULT_CLINIC_TIMEZONE = "Africa/Tunis";
export const CLINIC_OPENING_HOUR = 8;
export const CLINIC_CLOSING_HOUR = 16;
export const CLINIC_SLOT_DURATION_MINUTES = 30;
