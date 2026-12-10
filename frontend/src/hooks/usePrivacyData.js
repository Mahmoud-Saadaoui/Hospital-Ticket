import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteMyAccount, exportMyData } from "../api/usersApi";
import { downloadJson } from "../utils/downloadJson";
import useAuth from "./useAuth";

// T43: downloads everything the clinic holds about the patient as JSON.
export const useExportMyData = () =>
  useMutation({
    mutationFn: exportMyData,
    onSuccess: (response) => {
      const day = new Date().toISOString().slice(0, 10);
      downloadJson(response?.data ?? {}, `my-data-${day}.json`);
    },
  });

// T43: deletes (anonymizes) the account, then ends the local session.
export const useDeleteMyAccount = () => {
  const { logout } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteMyAccount,
    onSuccess: async () => {
      try {
        await logout();
      } catch {
        // The server already revoked every session; the local one is cleared anyway.
      }
      queryClient.clear();
    },
  });
};
