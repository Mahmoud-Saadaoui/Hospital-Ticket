import { useMutation } from "@tanstack/react-query";
import { resendVerificationEmail, verifyEmail } from "../api/authApi";

export const useVerifyEmail = () =>
  useMutation({
    mutationFn: verifyEmail,
  });

export const useResendVerificationEmail = () =>
  useMutation({
    mutationFn: resendVerificationEmail,
  });
