import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  bulkCancelAppointments,
  getAdminOverview,
  getScheduleConflicts,
  getWorkspace,
} from "../api/workspaceApi";

// Under the "appointments" key so every appointment mutation refreshes it.
export const useWorkspace = (params) =>
  useQuery({
    queryKey: ["appointments", "workspace", params],
    queryFn: () => getWorkspace(params),
    placeholderData: keepPreviousData,
  });

// T41: appointments the current schedule rules no longer allow.
export const useScheduleConflicts = (params = {}) =>
  useQuery({
    queryKey: ["appointments", "conflicts", params],
    queryFn: () => getScheduleConflicts(params),
  });

// T45: admin overview. Under "appointments" so status changes refresh it.
export const useAdminOverview = () =>
  useQuery({
    queryKey: ["appointments", "overview"],
    queryFn: getAdminOverview,
  });

export const useBulkCancel = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: bulkCancelAppointments,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });
};

export default useWorkspace;
