import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getDoctorAvailability } from "../api/doctorsApi";
import getApiError from "../utils/apiError";

// T34: free slots from GET /doctor/:id/availability. Every booking path
// (patient, walk-in, follow-up) reads them through this hook.
export const availabilityKey = (doctorId) => ["availability", doctorId];

export const useAvailability = (doctorId, { from, to }) =>
  useQuery({
    queryKey: [...availabilityKey(doctorId), from, to],
    queryFn: () => getDoctorAvailability(doctorId, { from, to }),
    enabled: Boolean(doctorId && from && to),
    staleTime: 15 * 1000,
  });

// Booking errors that mean "the slot you picked is gone": refresh and pick again.
const SLOT_CONFLICT_CODES = new Set(["SLOT_BOOKED", "SLOT_NOT_AVAILABLE", "FOLLOW_UP_SLOT_BOOKED"]);

export const isSlotConflict = (error) => SLOT_CONFLICT_CODES.has(getApiError(error).code);

// Refetches one doctor's availability (or every doctor's when no id is given).
export const useRefreshAvailability = () => {
  const queryClient = useQueryClient();
  return (doctorId) =>
    queryClient.invalidateQueries({
      queryKey: doctorId ? availabilityKey(doctorId) : ["availability"],
    });
};
