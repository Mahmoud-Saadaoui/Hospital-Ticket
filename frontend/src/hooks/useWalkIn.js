import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  checkPatientDuplicates,
  createWalkIn,
  searchPatientProfiles,
} from "../api/walkInApi";

export const MIN_SEARCH_LENGTH = 2;

export const usePatientProfileSearch = (q) =>
  useQuery({
    queryKey: ["patientProfiles", "search", q],
    queryFn: () => searchPatientProfiles(q),
    enabled: typeof q === "string" && q.trim().length >= MIN_SEARCH_LENGTH,
  });

export const useCheckPatientDuplicates = () =>
  useMutation({ mutationFn: checkPatientDuplicates });

export const useCreateWalkIn = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createWalkIn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patientProfiles"] });
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });
};
