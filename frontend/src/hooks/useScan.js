import { useMutation } from "@tanstack/react-query";
import { checkInAppointment, resolveScan } from "../api/scanApi";

export const useResolveScan = () =>
  useMutation({ mutationFn: resolveScan });

export const useCheckInAppointment = () =>
  useMutation({ mutationFn: checkInAppointment });
