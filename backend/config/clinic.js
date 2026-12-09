// Defaults only (D8). The clinic timezone lives in ClinicConfig and is read
// through services/clinicConfigService.js; nothing else should use DEFAULT_TIMEZONE.
const DEFAULT_TIMEZONE = "Africa/Tunis";
const CLINIC_OPENING_HOUR = 8;
const CLINIC_CLOSING_HOUR = 16;
const CLINIC_SLOT_DURATION_MINUTES = 30;

module.exports = {
  DEFAULT_TIMEZONE,
  CLINIC_OPENING_HOUR,
  CLINIC_CLOSING_HOUR,
  CLINIC_SLOT_DURATION_MINUTES,
};
