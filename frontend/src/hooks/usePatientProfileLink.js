import { useMutation } from "@tanstack/react-query";
import { linkPatientProfile } from "../api/patientProfilesApi";

export const usePatientProfileLink = () =>
  useMutation({ mutationFn: linkPatientProfile });
