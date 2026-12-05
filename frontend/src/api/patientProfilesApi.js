import axiosInstance from "./axiosInstance";

export const linkPatientProfile = async ({
  patientProfileId,
  userId,
  attestation,
}) => {
  const response = await axiosInstance.post(
    `/users/patient-profiles/${patientProfileId}/link-user`,
    { userId, method: "in_person", attestation }
  );
  return response.data;
};
