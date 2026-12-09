// Mirrors AUDIT_ACTIONS in backend/services/auditService.js.
export const AUDIT_ACTIONS = [
  "staff.create",
  "staff.update",
  "staff.activate",
  "staff.deactivate",
  "staff.password_reset",
  "admin.create",
  "admin.update",
  "admin.activate",
  "admin.deactivate",
  "admin.demote",
  "admin.password_reset",
  "user.deactivate",
  "doctor.create",
  "doctor.update",
  "doctor.photo_update",
  "doctor.suspend",
  "doctor.reactivate",
  "doctor.delete",
  "specialty.create",
  "specialty.update",
  "specialty.delete",
  "clinic.specialty_mode",
  "clinic.timezone",
  "clinic.setup",
  "clinic.settings_update",
  "clinic.logo_update",
];

// i18n keys cannot contain dots, so "staff.create" becomes "staff_create".
export const auditActionKey = (action) => `audit.actions.${action.replace(".", "_")}`;
