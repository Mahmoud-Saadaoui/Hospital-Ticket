import axiosInstance from "./axiosInstance";

// Drops empty filters so the backend applies its defaults.
const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== "")
  );

// { items, counts, pagination } scoped to the current staff or admin.
export const getWorkspace = async (params) => {
  const response = await axiosInstance.get("/appointment/workspace", {
    params: cleanParams(params),
  });
  return response.data;
};

// T41: { items (each with conflictReason), pagination } of the upcoming
// appointments that the current hours, closures, schedules or absences no
// longer allow.
export const getScheduleConflicts = async (params) => {
  const response = await axiosInstance.get("/appointment/workspace", {
    params: cleanParams({ ...params, conflicts: "true" }),
  });
  return response.data;
};

// T41: { results: [{id, ok, code?}], cancelled, failed }. Each id is cancelled
// on its own, so some can fail while the others succeed.
export const bulkCancelAppointments = async ({ ids, reason }) => {
  const response = await axiosInstance.post("/appointment/bulk-cancel", { ids, reason });
  return response.data;
};

// T45 (admin): { today: {date, counts, bySpecialty}, next7Days, noShow, checklist }.
export const getAdminOverview = async () => {
  const response = await axiosInstance.get("/appointment/workspace/overview");
  return response.data;
};
