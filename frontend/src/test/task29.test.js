import { describe, expect, it } from "vitest";
import {
  isCameraScannerEnabled,
  normalizeScannerInput,
} from "../utils/scanner";

describe("TASK-29 scanner input", () => {
  it("normalizes focused/manual scanner typing and rejects malformed empty input", () => {
    expect(normalizeScannerInput("  TOKEN-ABC-123  ")).toBe("TOKEN-ABC-123");
    expect(normalizeScannerInput("")).toBeNull();
    expect(normalizeScannerInput("   ")).toBeNull();
    expect(normalizeScannerInput(null)).toBeNull();
  });

  it("keeps camera support behind an explicit feature flag", () => {
    expect(isCameraScannerEnabled("true")).toBe(true);
    expect(isCameraScannerEnabled(true)).toBe(true);
    expect(isCameraScannerEnabled("false")).toBe(false);
    expect(isCameraScannerEnabled(undefined)).toBe(false);
  });
});
