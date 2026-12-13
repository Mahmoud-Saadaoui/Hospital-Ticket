import axiosInstance from "./axiosInstance";

export const createWalkIn = async (payload) => {
  const response = await axiosInstance.post("/appointment/walk-ins", payload);
  return response.data;
};

export const searchPatientProfiles = async (q) => {
  const response = await axiosInstance.get("/users/patient-profiles", { params: { q } });
  return response.data;
};

export const checkPatientDuplicates = async ({ firstName, lastName, phone, email }) => {
  const response = await axiosInstance.post("/users/patient-profiles/check-duplicates", {
    firstName,
    lastName,
    phone,
    email,
  });
  return response.data;
};
