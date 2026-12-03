import axiosInstance from "./axiosInstance";

export const resendTicket = async (appointmentId) => {
  const response = await axiosInstance.post(
    `/appointment/${appointmentId}/resend-ticket`
  );
  return response.data;
};
