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
