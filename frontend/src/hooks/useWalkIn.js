import { useMutation } from "@tanstack/react-query";
import { createWalkIn } from "../api/walkInApi";

export const useCreateWalkIn = () =>
  useMutation({ mutationFn: createWalkIn });
