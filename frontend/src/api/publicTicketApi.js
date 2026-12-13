import axiosInstance from "./axiosInstance";

// T55: the read-only ticket behind the printed QR. Public: no auth header.
export const getPublicTicket = async (token) => {
  const response = await axiosInstance.get(
    `/appointment/public/${encodeURIComponent(token)}`,
    { skipAuth: true, skipAuthRefresh: true }
  );
  return response.data;
};
