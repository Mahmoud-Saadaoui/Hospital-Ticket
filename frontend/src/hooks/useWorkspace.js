import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getWorkspace } from "../api/workspaceApi";

// Under the "appointments" key so every appointment mutation refreshes it.
export const useWorkspace = (params) =>
  useQuery({
    queryKey: ["appointments", "workspace", params],
    queryFn: () => getWorkspace(params),
    placeholderData: keepPreviousData,
  });

export default useWorkspace;
