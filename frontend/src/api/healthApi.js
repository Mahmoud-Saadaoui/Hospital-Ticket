import axiosInstance from "./axiosInstance";

// Liveness endpoint; also returns the running version (T53).
export const getHealth = async () => {
  const response = await axiosInstance.get("/health", { skipAuth: true });
  return response.data;
};
