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

// T42: accept the privacy policy version the user was shown.
export const acceptPrivacyPolicy = async ({ version }) => {
  const response = await axiosInstance.post("/users/me/consent", { version });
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
    username: payload.username,
    email: payload.email,
    password: payload.password,
    specialtyIds: payload.specialtyIds,
    allSpecialties: payload.allSpecialties,
  });
  return response.data;
};

export const updateStaff = async (staffId, payload) => {
  const response = await axiosInstance.patch(`/users/staff/${staffId}`, {
    name: payload.name,
    specialtyIds: payload.specialtyIds,
    allSpecialties: payload.allSpecialties,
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

export const getAdmins = async () => {
  const response = await axiosInstance.get("/users/admins");
  return response.data;
};

export const createAdmin = async (payload) => {
  const response = await axiosInstance.post("/users/admins", {
    name: payload.name,
    username: payload.username,
    email: payload.email,
    password: payload.password,
  });
  return response.data;
};

export const updateAdmin = async (adminId, payload) => {
  const response = await axiosInstance.patch(`/users/admins/${adminId}`, {
    name: payload.name,
  });
  return response.data;
};

export const setAdminActive = async (adminId, isActive) => {
  const response = await axiosInstance.post(
    `/users/admins/${adminId}/${isActive ? "activate" : "deactivate"}`
  );
  return response.data;
};

export const demoteAdmin = async (adminId, specialtyIds) => {
  const response = await axiosInstance.post(`/users/admins/${adminId}/demote`, {
    specialtyIds,
  });
  return response.data;
};

export const setAdminPassword = async (adminId, newPassword) => {
  const response = await axiosInstance.post(`/users/admins/${adminId}/password`, {
    newPassword,
  });
  return response.data;
};

export const getAuditLog = async (filters = {}) => {
  const params = Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== undefined && value !== "")
  );
  const response = await axiosInstance.get("/users/audit", { params });
  return response.data;
};

// T40: final email delivery failures and an admin resend.
export const getFailedNotifications = async ({ page, limit } = {}) => {
  const response = await axiosInstance.get("/users/notifications/failed", {
    params: { page, limit },
  });
  return response.data;
};

export const resendNotification = async (deliveryId) => {
  const response = await axiosInstance.post(`/users/notifications/${deliveryId}/resend`);
  return response.data;
};

// T43: the caller's own data, and account deletion after re-authentication.
export const exportMyData = async () => {
  const response = await axiosInstance.get("/users/me/export");
  return response.data;
};

export const deleteMyAccount = async ({ password, googleCredential }) => {
  const response = await axiosInstance.delete("/users/me", {
    data: password ? { password } : { googleCredential },
  });
  return response.data;
};

// T56: walk-in profiles under the caller's verified email.
export const getClaimableProfiles = async () => {
  const response = await axiosInstance.get("/users/me/claimable-profiles");
  return response.data;
};

export const claimWalkInProfile = async (profileId) => {
  const response = await axiosInstance.post("/users/me/claim-walk-in", { profileId });
  return response.data;
};

export const declineClaimableProfile = async (profileId) => {
  const response = await axiosInstance.post(`/users/me/claimable-profiles/${profileId}/decline`);
  return response.data;
};
