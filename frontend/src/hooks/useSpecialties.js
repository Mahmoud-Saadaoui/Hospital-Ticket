import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  createSpecialty,
  deleteSpecialty,
  getSpecialties,
  setSpecialtyMode,
  updateSpecialty,
} from "../api/specialtiesApi";

export const useSpecialties = (locale, active = true) => {
  const { i18n } = useTranslation();
  const requestedLocale = locale || i18n.language;
  return useQuery({
    queryKey: ["specialties", { locale: requestedLocale, active }],
    queryFn: () => getSpecialties({ locale: requestedLocale, active }),
  });
};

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

export const useDeleteSpecialty = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteSpecialty,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["specialties"] }),
  });
};
