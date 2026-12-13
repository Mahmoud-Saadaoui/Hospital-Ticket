import { useQuery } from "@tanstack/react-query";
import { getPublicTicket } from "../api/publicTicketApi";

export const usePublicTicket = (token) =>
  useQuery({
    queryKey: ["publicTicket", token],
    queryFn: async () => (await getPublicTicket(token))?.data?.ticket || null,
    enabled: Boolean(token),
    // A 404 stays a 404; retrying only spends the rate limit.
    retry: false,
  });

export default usePublicTicket;
