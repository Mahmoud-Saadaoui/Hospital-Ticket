import axiosInstance from "./axiosInstance";

export const getSpecialties = async ({ active = true, locale } = {}) => {
  const response = await axiosInstance.get("/specialties", {
    skipAuth: true,
    params: { active, locale },
  });
  return response.data;
};

export const createSpecialty = async (payload) => {
  const response = await axiosInstance.post("/specialties", payload);
  return response.data;
};

export const updateSpecialty = async (specialtyId, payload) => {
  const response = await axiosInstance.patch(`/specialties/${specialtyId}`, payload);
  return response.data;
};

export const deleteSpecialty = async (specialtyId) => {
  const response = await axiosInstance.delete(`/specialties/${specialtyId}`);
  return response.data;
};

export const setSpecialtyMode = async (mode) => {
  const response = await axiosInstance.patch("/specialties/config/mode", { mode });
  return response.data;
};
