import {
  CLINIC_CLOSING_HOUR,
  CLINIC_OPENING_HOUR,
  CLINIC_SLOT_DURATION_MINUTES,
} from "../config/clinic.js";
import {
  clinicLocalToUtc,
  formatTime,
  getClinicDateKey,
  getClinicTimeZone,
} from "./date.js";

export const getAppointmentSlots = (
  selectedDate = new Date(),
  referenceDate = new Date(),
  locale = "en",
  timeZone = getClinicTimeZone()
) => {
  const clinicDateKey =
    typeof selectedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)
      ? selectedDate
      : getClinicDateKey(selectedDate, timeZone);
  if (!clinicDateKey) return [];

  const slots = [];

  for (
    let minutes = CLINIC_OPENING_HOUR * 60;
    minutes < CLINIC_CLOSING_HOUR * 60;
    minutes += CLINIC_SLOT_DURATION_MINUTES
  ) {
    const slot = clinicLocalToUtc(
      clinicDateKey,
      Math.floor(minutes / 60),
      minutes % 60,
      timeZone
    );

    if (slot <= referenceDate) {
      continue;
    }

    slots.push({
      value: slot.toISOString(),
      label: formatTime(slot, locale, timeZone),
      date: slot,
    });
  }

  return slots;
};

export const getAppointmentTimeRange = () => ({
  openingHour: CLINIC_OPENING_HOUR,
  closingHour: CLINIC_CLOSING_HOUR,
  slotDurationMinutes: CLINIC_SLOT_DURATION_MINUTES,
});
