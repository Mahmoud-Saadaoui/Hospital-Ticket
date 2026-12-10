import { useMutation } from "@tanstack/react-query";
import { changePassword, forgotPassword, resetPassword } from "../api/authApi";

export const useChangePassword = () =>
  useMutation({
    mutationFn: changePassword,
  });

export const useForgotPassword = () =>
  useMutation({
    mutationFn: forgotPassword,
  });

export const useResetPassword = () =>
  useMutation({
    mutationFn: resetPassword,
  });
