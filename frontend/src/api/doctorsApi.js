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

// Admin only (T30): weekly schedule and absences. Each mutation returns the
// doctor's booked appointments that now fall outside the rules, as `conflicts`.
export const getDoctorSchedule = async (doctorId) => {
  const response = await axiosInstance.get(`/doctor/${encodeURIComponent(doctorId)}/schedule`);
  return response.data;
};

export const updateDoctorSchedule = async (doctorId, schedule) => {
  const response = await axiosInstance.put(
    `/doctor/${encodeURIComponent(doctorId)}/schedule`,
    schedule
  );
  return response.data;
};

export const getDoctorAbsences = async (doctorId, { from, to } = {}) => {
  const response = await axiosInstance.get(`/doctor/${encodeURIComponent(doctorId)}/absences`, {
    params: { from: from || undefined, to: to || undefined },
  });
  return response.data;
};

export const createDoctorAbsence = async (doctorId, absence) => {
  const response = await axiosInstance.post(
    `/doctor/${encodeURIComponent(doctorId)}/absences`,
    absence
  );
  return response.data;
};

export const deleteDoctorAbsence = async (doctorId, absenceId) => {
  const response = await axiosInstance.delete(
    `/doctor/${encodeURIComponent(doctorId)}/absences/${encodeURIComponent(absenceId)}`
  );
  return response.data;
};

// T34: a doctor's free slots (public, no patient data). `from` and `to` are
// clinic-local "YYYY-MM-DD" keys, at most 31 days apart.
// Returns { data: { days: [{ date, slots: [{ start, label }] }] } }.
export const getDoctorAvailability = async (doctorId, { from, to }) => {
  const response = await axiosInstance.get(
    `/doctor/${encodeURIComponent(doctorId)}/availability`,
    { skipAuth: true, params: { from, to } }
  );
  return response.data;
};
