import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createDoctor,
  createDoctorAbsence,
  deleteDoctor,
  deleteDoctorAbsence,
  getDoctor,
  getDoctorAbsences,
  getDoctorSchedule,
  getDoctorPatients,
  getDoctors,
  getPublicDoctor,
  getPublicDoctors,
  reactivateDoctor,
  suspendDoctor,
  uploadDoctorImage,
  updateDoctor,
  updateDoctorSchedule,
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
    meta: { successMessage: "admin.doctorSaved" },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors", "all"] });
    },
  });
};

export const useUpdateDoctor = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ doctorId, payload }) => updateDoctor(doctorId, payload),
    meta: { successMessage: "admin.doctorSaved" },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors", "all"] });
    },
  });
};

export const useDeleteDoctor = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteDoctor,
    meta: { successMessage: "admin.doctorDeleted" },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors", "all"] });
    },
  });
};

export const useSuspendDoctor = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ doctorId, reason }) => suspendDoctor(doctorId, reason),
    meta: { successMessage: "toast.statusChanged", errorToast: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["doctors"] }),
  });
};

export const useReactivateDoctor = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: reactivateDoctor,
    meta: { successMessage: "toast.statusChanged", errorToast: true },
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

// Admin: one doctor's full record (name and specialty for the schedule page).
export const useDoctor = (doctorId) =>
  useQuery({
    queryKey: ["doctors", "detail", doctorId],
    queryFn: () => getDoctor(doctorId),
    enabled: Boolean(doctorId),
  });

// T31: weekly schedule and absences (admin).
export const doctorScheduleKey = (doctorId) => ["doctors", doctorId, "schedule"];
export const doctorAbsencesKey = (doctorId) => ["doctors", doctorId, "absences"];

export const useDoctorSchedule = (doctorId) =>
  useQuery({
    queryKey: doctorScheduleKey(doctorId),
    queryFn: () => getDoctorSchedule(doctorId),
    enabled: Boolean(doctorId),
  });

export const useDoctorAbsences = (doctorId, { from, to } = {}) =>
  useQuery({
    queryKey: [...doctorAbsencesKey(doctorId), from || "", to || ""],
    queryFn: () => getDoctorAbsences(doctorId, { from, to }),
    enabled: Boolean(doctorId),
    placeholderData: keepPreviousData,
  });

export const useUpdateDoctorSchedule = (doctorId) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (schedule) => updateDoctorSchedule(doctorId, schedule),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: doctorScheduleKey(doctorId) }),
  });
};

export const useCreateDoctorAbsence = (doctorId) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (absence) => createDoctorAbsence(doctorId, absence),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: doctorAbsencesKey(doctorId) }),
  });
};

export const useDeleteDoctorAbsence = (doctorId) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (absenceId) => deleteDoctorAbsence(doctorId, absenceId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: doctorAbsencesKey(doctorId) }),
  });
};

// Landing page: the first public doctors, all specialties.
export const useFeaturedDoctors = (limit = 4) =>
  useQuery({
    queryKey: ["doctors", "public", "featured", { limit }],
    queryFn: () => getPublicDoctors({ page: 1, limit }),
  });
