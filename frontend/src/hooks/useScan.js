import { useMutation, useQueryClient } from "@tanstack/react-query";
import { checkInAppointment, resolveScan } from "../api/scanApi";

export const useResolveScan = () =>
  useMutation({ mutationFn: resolveScan });

export const useCheckInAppointment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: checkInAppointment,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["appointments"] }),
  });
};
