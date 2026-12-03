import axiosInstance from "./axiosInstance";

export const resolveScan = async (barcode) => {
  const response = await axiosInstance.post("/appointment/scan/resolve", { barcode });
  return response.data;
};

export const checkInAppointment = async ({ appointmentId, barcode }) => {
  const response = await axiosInstance.post(
    `/appointment/${appointmentId}/check-in`,
    { barcode }
  );
  return response.data;
};
