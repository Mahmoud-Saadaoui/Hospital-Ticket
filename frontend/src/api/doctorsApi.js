import axiosInstance from "./axiosInstance";

// Public directory: active doctors only, safe projection
// ({ id, fullName, specialty: { id, name }, bio, profilePhoto: { url }, status }).
export const getPublicDoctors = async ({ specialtyId, page = 1, limit = 10 } = {}) => {
  const response = await axiosInstance.get("/doctor", {
    skipAuth: true,
    params: { specialtyId: specialtyId || undefined, page, limit },
  });
  return response.data;
};

export const getPublicDoctor = async (doctorId) => {
  const response = await axiosInstance.get(`/doctor/${encodeURIComponent(doctorId)}`, {
    skipAuth: true,
  });
  return response.data;
};

export const createDoctor = async (payload) => {
  const response = await axiosInstance.post("/doctor/new", {
    fullName: payload.fullName,
    specialtyId: payload.specialtyId,
    email: payload.email,
    phone: payload.phone,
    bio: payload.bio,
  });
  return response.data;
};

export const getDoctors = async ({ page = 1, limit = 10 } = {}) => {
  const response = await axiosInstance.get("/doctor/doctors", {
    params: { page, limit },
  });
  return response.data;
};

export const getDoctor = async (doctorId) => {
  const response = await axiosInstance.get(`/doctor/doctors/${doctorId}`);
  return response.data;
};

export const getDoctorPatients = async (doctorId) => {
  const response = await axiosInstance.get(
    `/doctor/doctors/${doctorId}/patients`
  );
  return response.data;
};

export const updateDoctor = async (doctorId, payload) => {
  const response = await axiosInstance.put(`/doctor/doctors/${doctorId}`, {
    fullName: payload.fullName,
    specialtyId: payload.specialtyId,
    email: payload.email,
    phone: payload.phone,
    bio: payload.bio,
  });

  return response.data;
};

export const deleteDoctor = async (doctorId) => {
  const response = await axiosInstance.delete(`/doctor/doctors/${doctorId}`);
  return response.data;
};

export const suspendDoctor = async (doctorId, reason = "") => {
  const response = await axiosInstance.post(`/doctor/doctors/${doctorId}/suspend`, { reason });
  return response.data;
};

export const reactivateDoctor = async (doctorId) => {
  const response = await axiosInstance.post(`/doctor/doctors/${doctorId}/reactivate`);
  return response.data;
};

export const uploadDoctorImage = async (doctorId, file) => {
  const formData = new FormData();
  formData.append("image", file);

  const response = await axiosInstance.post(
    `/doctor/upload-doctor-image/${doctorId}`,
    formData
  );

  return response.data;
};
