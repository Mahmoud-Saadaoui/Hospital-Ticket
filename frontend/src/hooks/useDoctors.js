import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createDoctor,
  deleteDoctor,
  getDoctorPatients,
  getDoctors,
  getPublicDoctor,
  getPublicDoctors,
  reactivateDoctor,
  suspendDoctor,
  uploadDoctorImage,
  updateDoctor,
} from "../api/doctorsApi";

export const useDoctorsBySpecialty = (specialtyId, page = 1, limit = 10) =>
  useQuery({
    queryKey: ["doctors", "public", specialtyId, { page, limit }],
    queryFn: () => getPublicDoctors({ specialtyId, page, limit }),
    enabled: Boolean(specialtyId),
    placeholderData: keepPreviousData,
  });

export const usePublicDoctor = (doctorId, { initialDoctor } = {}) =>
  useQuery({
    queryKey: ["doctors", "public", "detail", doctorId],
    queryFn: () => getPublicDoctor(doctorId),
    enabled: Boolean(doctorId),
    initialData: initialDoctor ? { data: { doctor: initialDoctor } } : undefined,
  });

export const useDoctors = (page = 1, limit = 10) =>
  useQuery({
    queryKey: ["doctors", "all", { page, limit }],
    queryFn: () => getDoctors({ page, limit }),
    placeholderData: keepPreviousData,
  });

export const useDoctorPatients = (doctorId) =>
  useQuery({
    queryKey: ["doctors", doctorId, "patients"],
    queryFn: () => getDoctorPatients(doctorId),
    enabled: Boolean(doctorId),
  });

export const useCreateDoctor = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createDoctor,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors", "all"] });
    },
  });
};

export const useUpdateDoctor = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ doctorId, payload }) => updateDoctor(doctorId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors", "all"] });
    },
  });
};

export const useDeleteDoctor = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteDoctor,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors", "all"] });
    },
  });
};

export const useSuspendDoctor = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ doctorId, reason }) => suspendDoctor(doctorId, reason),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["doctors"] }),
  });
};

export const useReactivateDoctor = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: reactivateDoctor,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["doctors"] }),
  });
};

export const useUploadDoctorImage = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ doctorId, file }) => uploadDoctorImage(doctorId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors", "all"] });
    },
  });
};
