import axiosInstance from "./axiosInstance";

export const printAppointment = async ({ appointmentId, reason }) => {
  const response = await axiosInstance.post(
    `/appointment/${appointmentId}/print`,
    { reason }
  );
  return response.data;
};
