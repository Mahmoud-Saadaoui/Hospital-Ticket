export const ROLES = Object.freeze({
  ADMIN: "admin",
  STAFF: "staff",
  PATIENT: "patient",
});

export const hasRole = (user, role) =>
  Array.isArray(user?.roles) && user.roles.includes(role);

export const getRoleLabel = (role, translate) =>
  translate(`roles.${role}`, { defaultValue: role });
