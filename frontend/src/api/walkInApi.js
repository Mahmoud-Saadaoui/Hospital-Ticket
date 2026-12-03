import axiosInstance from "./axiosInstance";

export const createWalkIn = async (payload) => {
  const response = await axiosInstance.post("/appointment/walk-ins", payload);
  return response.data;
};
