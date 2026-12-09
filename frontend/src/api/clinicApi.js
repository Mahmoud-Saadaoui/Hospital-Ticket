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
