import axiosInstance from "./axiosInstance";

export const getPublicClinic = async () => {
  const response = await axiosInstance.get("/clinic/public", { skipAuth: true });
  return response.data;
};

// Admin only (T26).
export const getClinicSettings = async () => {
  const response = await axiosInstance.get("/clinic/settings");
  return response.data;
};

export const updateClinicSettings = async (patch) => {
  const response = await axiosInstance.patch("/clinic/settings", patch);
  return response.data;
};

export const uploadClinicLogo = async (file) => {
  const formData = new FormData();
  formData.append("logo", file);
  const response = await axiosInstance.post("/clinic/logo", formData);
  return response.data;
};

// Admin only (T28): weekly hours and closures. Each mutation returns the
// booked appointments that now fall outside the rules, as `conflicts`.
export const getClinicHours = async () => {
  const response = await axiosInstance.get("/clinic/hours");
  return response.data;
};

export const updateClinicHours = async (hours) => {
  const response = await axiosInstance.put("/clinic/hours", hours);
  return response.data;
};

export const getClinicClosures = async ({ from, to } = {}) => {
  const response = await axiosInstance.get("/clinic/closures", { params: { from, to } });
  return response.data;
};

export const createClinicClosure = async (closure) => {
  const response = await axiosInstance.post("/clinic/closures", closure);
  return response.data;
};

export const deleteClinicClosure = async (id) => {
  const response = await axiosInstance.delete(`/clinic/closures/${encodeURIComponent(id)}`);
  return response.data;
};
