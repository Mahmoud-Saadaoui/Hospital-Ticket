import { useMutation, useQuery } from "@tanstack/react-query";
import { getTicketImage, resendTicket } from "../api/ticketApi";

export const useResendTicket = () =>
  useMutation({ mutationFn: resendTicket });

// The token never changes, so a loaded image never goes stale.
export const useTicketImage = (appointmentId, format) =>
  useQuery({
    queryKey: ["ticket-image", appointmentId, format],
    queryFn: () => getTicketImage({ appointmentId, format }),
    enabled: Boolean(appointmentId),
    staleTime: Infinity,
    retry: false,
  });
