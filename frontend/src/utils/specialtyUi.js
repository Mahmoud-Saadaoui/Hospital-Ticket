export const shouldShowSpecialtySelector = (specialtyMode, specialtyCount = 0) =>
  specialtyMode !== "single" || specialtyCount > 1;

export const getSpecialtyDisplayName = (specialty, language = "en") => {
  if (!specialty) return "";
  if (typeof specialty === "string") return specialty;
  return specialty.localizedName || specialty.name?.[language] || specialty.name?.en || "";
};
