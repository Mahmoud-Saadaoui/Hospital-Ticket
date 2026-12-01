const cleanupAppointments = () => {
  // Deliberately disabled in TASK-03. Status-based expiry belongs to TASK-27,
  // after Appointment.status and its audit trail exist.
  return { enabled: false, writesPerformed: 0 };
};

module.exports = cleanupAppointments;
