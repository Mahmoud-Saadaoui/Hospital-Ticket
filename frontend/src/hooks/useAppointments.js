import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  cancelAppointment,
  completeAppointment,
  createAppointment,
  getAllAppointments,
  getMyAppointments,
} from "../api/appointmentsApi";
import { CLINIC_QUERY_KEY } from "./useClinic";

export const useMyAppointments = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: ["appointments", "mine"],
    queryFn: getMyAppointments,
    enabled,
  });

export const useAllAppointments = () =>
  useQuery({
    queryKey: ["appointments", "all"],
    queryFn: getAllAppointments,
  });

export const useCreateAppointment = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createAppointment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
    onError: (error) => {
      // T42: the policy version was raised since the page loaded; reloading
      // the clinic data shows the re-accept banner.
      if (error?.response?.data?.data?.code === "CONSENT_REQUIRED") {
        queryClient.invalidateQueries({ queryKey: CLINIC_QUERY_KEY });
      }
    },
  });
};

export const useCancelAppointment = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: cancelAppointment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });
};

export const useCompleteAppointment = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: completeAppointment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });
};
