import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createSpecialty,
  getSpecialties,
  setSpecialtyMode,
  updateSpecialty,
} from "../api/specialtiesApi";

export const useSpecialties = (locale) =>
  useQuery({
    queryKey: ["specialties", { locale }],
    queryFn: () => getSpecialties({ locale }),
  });

export const useCreateSpecialty = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createSpecialty,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["specialties"] }),
  });
};

export const useUpdateSpecialty = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ specialtyId, payload }) => updateSpecialty(specialtyId, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["specialties"] }),
  });
};

export const useSetSpecialtyMode = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setSpecialtyMode,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["specialties"] }),
  });
};
