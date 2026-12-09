import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  createClinicClosure,
  deleteClinicClosure,
  getClinicClosures,
  getClinicHours,
  getClinicSettings,
  getPublicClinic,
  updateClinicHours,
  updateClinicSettings,
  uploadClinicLogo,
} from "../api/clinicApi";
import { applyClinicDefaultLanguage } from "../config/i18n";
import { setClinicTimeZone } from "../utils/date";

export const CLINIC_QUERY_KEY = ["clinic", "public"];
export const CLINIC_SETTINGS_QUERY_KEY = ["clinic", "settings"];
export const CLINIC_HOURS_QUERY_KEY = ["clinic", "hours"];
export const CLINIC_CLOSURES_QUERY_KEY = ["clinic", "closures"];

// Public clinic settings. The timezone is applied to utils/date.js before the
// data reaches any component, so every date renders in the clinic zone (D8).
// A visitor who never picked a language gets the clinic default (T27).
export const useClinic = () =>
  useQuery({
    queryKey: CLINIC_QUERY_KEY,
    queryFn: async () => {
      const response = await getPublicClinic();
      const clinic = response?.data?.clinic || {};
      applyClinicDefaultLanguage(clinic.defaultLanguage);
      return { ...clinic, timezone: setClinicTimeZone(clinic.timezone) };
    },
    staleTime: Infinity,
    // After a failed load, the header, footer and title also read this query.
    // A refetch would put it back to pending (no data yet) and ClinicGate
    // would unmount the app in a loop, so a failure stays as is (defaults apply).
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

// The clinic name in the given language, then the default language, then any.
export const getLocalizedClinicName = (name, language, defaultLanguage) =>
  [language, defaultLanguage, "fr", "en", "ar"].map((code) => name?.[code]).find(Boolean) || "";

// Name and logo for the header, footer and document title. Falls back to the
// app name while the clinic has no name.
export const useClinicBranding = () => {
  const { t, i18n } = useTranslation();
  const { data: clinic } = useClinic();
  const language = (i18n.resolvedLanguage || i18n.language || "fr").split("-")[0];
  const name = getLocalizedClinicName(clinic?.name, language, clinic?.defaultLanguage);
  return { name: name || t("header.appName"), logoUrl: clinic?.logo?.url || "" };
};

export const useClinicSettings = () =>
  useQuery({
    queryKey: CLINIC_SETTINGS_QUERY_KEY,
    queryFn: getClinicSettings,
  });

const useClinicMutation = (mutationFn) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CLINIC_SETTINGS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CLINIC_QUERY_KEY });
    },
  });
};

export const useUpdateClinicSettings = () => useClinicMutation(updateClinicSettings);
export const useUploadClinicLogo = () => useClinicMutation(uploadClinicLogo);

// T29: weekly hours and closures (admin).
export const useClinicHours = () =>
  useQuery({
    queryKey: CLINIC_HOURS_QUERY_KEY,
    queryFn: getClinicHours,
  });

export const useClinicClosures = ({ from, to } = {}) =>
  useQuery({
    queryKey: [...CLINIC_CLOSURES_QUERY_KEY, from || "", to || ""],
    queryFn: () => getClinicClosures({ from, to }),
    placeholderData: (previous) => previous,
  });

const useScheduleMutation = (mutationFn, queryKey) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
};

export const useUpdateClinicHours = () =>
  useScheduleMutation(updateClinicHours, CLINIC_HOURS_QUERY_KEY);
export const useCreateClinicClosure = () =>
  useScheduleMutation(createClinicClosure, CLINIC_CLOSURES_QUERY_KEY);
export const useDeleteClinicClosure = () =>
  useScheduleMutation(deleteClinicClosure, CLINIC_CLOSURES_QUERY_KEY);

export default useClinic;
