import { useMutation } from "@tanstack/react-query";
import { resendTicket } from "../api/ticketApi";

export const useResendTicket = () =>
  useMutation({ mutationFn: resendTicket });
