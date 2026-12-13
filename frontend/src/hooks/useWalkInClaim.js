import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { acceptInvite } from "../api/authApi";
import {
  claimWalkInProfile,
  declineClaimableProfile,
  getClaimableProfiles,
} from "../api/usersApi";

const CLAIMABLE_KEY = ["claimableProfiles"];

// T56: activate the account from the walk-in ticket email.
export const useAcceptInvite = () => useMutation({ mutationFn: acceptInvite });

export const useClaimableProfiles = ({ enabled = true } = {}) =>
  useQuery({ queryKey: CLAIMABLE_KEY, queryFn: getClaimableProfiles, enabled });

export const useClaimWalkIn = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: claimWalkInProfile,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CLAIMABLE_KEY });
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
    },
  });
};

export const useDeclineClaim = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: declineClaimableProfile,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CLAIMABLE_KEY }),
  });
};
