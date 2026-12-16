import { getClinicDateKey } from "./date";

export const WORKSPACE_STATUSES = ["booked", "checked_in", "completed", "cancelled", "no_show"];

const CANCELLABLE = new Set(["booked", "checked_in"]);
const PRINTABLE = new Set(["booked", "checked_in"]);

const isClinicToday = (value, now = new Date()) => {
  const key = getClinicDateKey(value);
  return Boolean(key) && key === getClinicDateKey(now);
};

// Which row actions apply to an appointment. The backend still checks them.
export const getRowActions = (appointment, now = new Date()) => ({
  checkIn: appointment.status === "booked" && isClinicToday(appointment.appointmentDate, now),
  cancel: CANCELLABLE.has(appointment.status),
  print: PRINTABLE.has(appointment.status),
  resend: appointment.status === "booked",
  complete: appointment.status === "checked_in",
});

// T57: where the "now" line goes in a day list sorted by time: before the first
// appointment that has not started yet (items.length when all are past).
export const getNowIndex = (appointments, now = new Date()) => {
  const index = appointments.findIndex(
    (appointment) => new Date(appointment.appointmentDate).getTime() >= now.getTime()
  );
  return index === -1 ? appointments.length : index;
};
