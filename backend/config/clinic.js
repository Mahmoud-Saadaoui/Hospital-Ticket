// Defaults only (D8). The clinic timezone lives in ClinicConfig and is read
// through services/clinicConfigService.js; nothing else should use DEFAULT_TIMEZONE.
const DEFAULT_TIMEZONE = "Africa/Tunis";
const CLINIC_OPENING_HOUR = 8;
const CLINIC_CLOSING_HOUR = 16;
const CLINIC_SLOT_DURATION_MINUTES = 30;

// T28: the durations an admin may choose for the clinic's default slot.
const SLOT_DURATIONS_MINUTES = [10, 15, 20, 30, 45, 60];

const pad = (hour) => `${String(hour).padStart(2, "0")}:00`;
// Same hours as before T28 (every day, 08:00-16:00) until the admin edits them.
const defaultWeeklyHours = () =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    closed: false,
    open: pad(CLINIC_OPENING_HOUR),
    close: pad(CLINIC_CLOSING_HOUR),
  }));

module.exports = {
  SLOT_DURATIONS_MINUTES,
  defaultWeeklyHours,
  DEFAULT_TIMEZONE,
  CLINIC_OPENING_HOUR,
  CLINIC_CLOSING_HOUR,
  CLINIC_SLOT_DURATION_MINUTES,
};
