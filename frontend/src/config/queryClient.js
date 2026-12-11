import { MutationCache, QueryClient } from "@tanstack/react-query";
import i18n from "./i18n";
import { toast } from "../utils/toast";
import { getApiErrorMessage } from "../utils/apiError";

const getStatus = (error) => error?.response?.status;

// Toasts are opt-in per mutation, through `meta`:
// - successMessage: i18n key shown when the mutation succeeds;
// - errorToast: true when the page does not show the error itself.
const mutationCache = new MutationCache({
  onSuccess: (_data, _variables, _context, mutation) => {
    const key = mutation.meta?.successMessage;
    if (key) toast.success(i18n.t(key));
  },
  onError: (error, _variables, _context, mutation) => {
    if (mutation.meta?.errorToast) {
      toast.error(getApiErrorMessage(error, i18n.t("errors.generic"), i18n.t));
    }
  },
});

const queryClient = new QueryClient({
  mutationCache,
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        const status = getStatus(error);

        if ([400, 401, 403, 404].includes(status)) {
          return false;
        }

        return failureCount < 2;
      },
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 5000),
      staleTime: 30 * 1000,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: false,
    },
  },
});

export default queryClient;
