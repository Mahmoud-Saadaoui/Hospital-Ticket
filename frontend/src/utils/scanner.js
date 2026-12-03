export const normalizeScannerInput = (value) => {
  const normalized = typeof value === "string" ? value.trim() : "";
  return normalized || null;
};

export const isCameraScannerEnabled = (value) => value === true || value === "true";
