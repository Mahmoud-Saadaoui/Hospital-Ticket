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
  updateStaff,
  updateUser,
  uploadUserImage,
} from "../api/usersApi";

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

export const useUpdateUser = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ userId, payload }) => updateUser(userId, payload),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["users", variables.userId] });
    },
  });
};

export const useDeleteUser = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
};

export const useUploadUserImage = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: uploadUserImage,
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff"] }),
  });
};

export const useUpdateStaff = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ staffId, payload }) => updateStaff(staffId, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff"] }),
  });
};

export const useSetStaffActive = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ staffId, isActive }) => setStaffActive(staffId, isActive),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff"] }),
  });
};

export const useSetStaffPassword = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ staffId, newPassword }) =>
      setStaffPassword(staffId, newPassword),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff"] }),
  });
};
