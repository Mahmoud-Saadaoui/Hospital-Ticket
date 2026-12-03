import { useMutation } from "@tanstack/react-query";
import { printAppointment } from "../api/printApi";

export const usePrintAppointment = () =>
  useMutation({ mutationFn: printAppointment });
