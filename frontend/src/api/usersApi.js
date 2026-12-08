import axiosInstance from "./axiosInstance";

export const getUsers = async () => {
  const response = await axiosInstance.get("/users/");
  return response.data;
};

export const getUser = async (userId) => {
  const response = await axiosInstance.get(`/users/${userId}`);
  return response.data;
};

export const getMe = async () => {
  const response = await axiosInstance.get("/users/me");
  return response.data;
};

export const updateMe = async (payload) => {
  const response = await axiosInstance.patch("/users/me", {
    name: payload.name,
    phone: payload.phone,
  });
  return response.data;
};

export const deleteUser = async (userId) => {
  const response = await axiosInstance.delete(`/users/${userId}`);
  return response.data;
};

export const getStaff = async () => {
  const response = await axiosInstance.get("/users/staff");
  return response.data;
};

export const createStaff = async (payload) => {
  const response = await axiosInstance.post("/users/staff", {
    name: payload.name,
    email: payload.email,
    password: payload.password,
    specialtyIds: payload.specialtyIds,
  });
  return response.data;
};

export const updateStaff = async (staffId, payload) => {
  const response = await axiosInstance.patch(`/users/staff/${staffId}`, {
    name: payload.name,
    specialtyIds: payload.specialtyIds,
  });
  return response.data;
};

export const setStaffActive = async (staffId, isActive) => {
  const response = await axiosInstance.post(
    `/users/staff/${staffId}/${isActive ? "activate" : "deactivate"}`
  );
  return response.data;
};

export const setStaffPassword = async (staffId, newPassword) => {
  const response = await axiosInstance.post(`/users/staff/${staffId}/password`, {
    newPassword,
  });
  return response.data;
};
