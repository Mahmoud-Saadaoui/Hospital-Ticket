import { useQuery } from "@tanstack/react-query";
import { getHealth } from "../api/healthApi";

export const APP_VERSION_QUERY_KEY = ["health", "version"];

// The version the backend is running (T53). It comes from GET /health, so the
// admin footer shows the deployed release, not the one the browser cached.
export const useAppVersion = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: APP_VERSION_QUERY_KEY,
    queryFn: async () => (await getHealth())?.data?.version || null,
    enabled,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
