import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  deleteUser,
  createStaff,
  getStaff,
  getUser,
  getUsers,
  setStaffActive,
  setStaffPassword,
  getMe,
  updateMe,
  updateStaff,
  getAdmins,
  createAdmin,
  updateAdmin,
  setAdminActive,
  demoteAdmin,
  setAdminPassword,
  getAuditLog,
  getFailedNotifications,
  resendNotification,
} from "../api/usersApi";

export const useFailedNotifications = (params) =>
  useQuery({
    queryKey: ["users", "notifications", "failed", params],
    queryFn: () => getFailedNotifications(params),
    placeholderData: (previous) => previous,
  });

export const useResendNotification = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: resendNotification,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["users", "notifications", "failed"] }),
  });
};

export const useAuditLog = (filters) =>
  useQuery({
    queryKey: ["users", "audit", filters],
    queryFn: () => getAuditLog(filters),
    placeholderData: (previous) => previous,
  });

export const useUsers = () =>
  useQuery({
    queryKey: ["users", "all"],
    queryFn: getUsers,
  });

export const useUser = (userId) =>
  useQuery({
    queryKey: ["users", userId],
    queryFn: () => getUser(userId),
    enabled: Boolean(userId),
  });

export const useMe = () =>
  useQuery({
    queryKey: ["users", "me"],
    queryFn: getMe,
  });

export const useUpdateMe = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateMe,
    onSuccess: (response) => {
      queryClient.setQueryData(["users", "me"], response);
    },
  });
};

export const useDeleteUser = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteUser,
    meta: { successMessage: "toast.deleted" },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
};

export const useStaff = () =>
  useQuery({
    queryKey: ["staff"],
    queryFn: getStaff,
  });

export const useCreateStaff = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createStaff,
    meta: { successMessage: "toast.saved" },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff"] }),
  });
};

export const useUpdateStaff = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ staffId, payload }) => updateStaff(staffId, payload),
    meta: { successMessage: "toast.saved" },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff"] }),
  });
};

export const useSetStaffActive = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ staffId, isActive }) => setStaffActive(staffId, isActive),
    meta: { successMessage: "toast.statusChanged", errorToast: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff"] }),
  });
};

export const useSetStaffPassword = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, newPassword }) => setStaffPassword(id, newPassword),
    meta: { successMessage: "toast.saved" },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff"] }),
  });
};

// Admin accounts (D3). Demoting also changes the staff list.
const useAdminMutation = (mutationFn, extraKeys = []) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    meta: { successMessage: "toast.saved" },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admins"] });
      extraKeys.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
    },
  });
};

export const useAdmins = () =>
  useQuery({
    queryKey: ["admins"],
    queryFn: getAdmins,
  });

export const useCreateAdmin = () => useAdminMutation(createAdmin);

export const useUpdateAdmin = () =>
  useAdminMutation(({ id, payload }) => updateAdmin(id, payload));

export const useSetAdminActive = () =>
  useAdminMutation(({ id, isActive }) => setAdminActive(id, isActive));

export const useDemoteAdmin = () =>
  useAdminMutation(({ id, specialtyIds }) => demoteAdmin(id, specialtyIds), [["staff"]]);

export const useSetAdminPassword = () =>
  useAdminMutation(({ id, newPassword }) => setAdminPassword(id, newPassword));
