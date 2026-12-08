import axiosInstance from "./axiosInstance";

export const createAppointment = async ({
  doctorId,
  appointmentDate,
  patientProfileId,
}) => {
  const response = await axiosInstance.post("/appointment/new", {
    doctorId,
    appointmentDate,
    ...(patientProfileId ? { patientProfileId } : {}),
  });

  return response.data;
};

export const getAllAppointments = async () => {
  const response = await axiosInstance.get("/appointment/");
  return response.data;
};

// The current patient's appointments: { upcoming, past, cancellationCutoffHours }.
export const getMyAppointments = async () => {
  const response = await axiosInstance.get("/appointment/mine");
  return response.data;
};

// Accepts an id, or { appointmentId, reason } for an optional reason.
export const cancelAppointment = async (input) => {
  const { appointmentId, reason } =
    typeof input === "object" && input !== null ? input : { appointmentId: input };
  const response = await axiosInstance.post(
    `/appointment/${appointmentId}/cancel`,
    reason ? { reason } : {}
  );

  return response.data;
};

// Completes a checked-in visit; followUp = { doctorId, date } books the next one.
export const completeAppointment = async ({ appointmentId, followUp }) => {
  const response = await axiosInstance.post(
    `/appointment/${appointmentId}/complete`,
    followUp ? { followUp } : {}
  );
  return response.data;
};
