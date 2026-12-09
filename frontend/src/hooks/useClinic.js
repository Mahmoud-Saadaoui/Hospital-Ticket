import { useQuery } from "@tanstack/react-query";
import { getPublicClinic } from "../api/clinicApi";
import { setClinicTimeZone } from "../utils/date";

export const CLINIC_QUERY_KEY = ["clinic", "public"];

// Public clinic settings. The timezone is applied to utils/date.js before the
// data reaches any component, so every date renders in the clinic zone (D8).
export const useClinic = () =>
  useQuery({
    queryKey: CLINIC_QUERY_KEY,
    queryFn: async () => {
      const response = await getPublicClinic();
      const clinic = response?.data?.clinic || {};
      return { ...clinic, timezone: setClinicTimeZone(clinic.timezone) };
    },
    staleTime: Infinity,
  });

export default useClinic;
