import { useMutation, useQueryClient } from "@tanstack/react-query";
import { acceptPrivacyPolicy } from "../api/usersApi";
import useAuth from "./useAuth";
import { CLINIC_QUERY_KEY, useClinic } from "./useClinic";

// T42: a logged-in patient whose accepted version is not the clinic's current
// privacy policy version must accept again; the API refuses booking until then.
export const usePrivacyConsent = () => {
  const { user, isAuthenticated, updateUser } = useAuth();
  const { data: clinic } = useClinic();
  const queryClient = useQueryClient();
  const policyVersion = clinic?.privacyPolicy?.version ?? null;

  const roles = user?.roles || [];
  const isPatientOnly = roles.length > 0 && roles.every((role) => role === "patient");
  const needsConsent =
    isAuthenticated && isPatientOnly && policyVersion !== null && user?.consentVersion !== policyVersion;

  const accept = useMutation({
    mutationFn: () => acceptPrivacyPolicy({ version: policyVersion }),
    onSuccess: (response) => {
      updateUser({ consentVersion: response?.data?.consent?.version ?? policyVersion });
    },
    onError: (error) => {
      // The admin raised the version meanwhile: reload the text to show it.
      if (error?.response?.data?.data?.code === "POLICY_VERSION_CHANGED") {
        queryClient.invalidateQueries({ queryKey: CLINIC_QUERY_KEY });
      }
    },
  });

  return { needsConsent, policyVersion, accept };
};

export default usePrivacyConsent;
