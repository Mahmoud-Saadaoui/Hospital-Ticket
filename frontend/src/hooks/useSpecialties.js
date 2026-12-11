import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  createSpecialty,
  deleteSpecialty,
  getSpecialties,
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
    meta: { successMessage: "toast.saved" },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["specialties"] }),
  });
};

export const useUpdateSpecialty = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ specialtyId, payload }) => updateSpecialty(specialtyId, payload),
    meta: { successMessage: "toast.saved" },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["specialties"] }),
  });
};

export const useDeleteSpecialty = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteSpecialty,
    meta: { successMessage: "toast.deleted" },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["specialties"] }),
  });
};
