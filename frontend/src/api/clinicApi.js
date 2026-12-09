import axiosInstance from "./axiosInstance";

export const getPublicClinic = async () => {
  const response = await axiosInstance.get("/clinic/public", { skipAuth: true });
  return response.data;
};
