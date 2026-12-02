import { describe, expect, it } from "vitest";
import {
  getSpecialtyDisplayName,
  shouldShowSpecialtySelector,
} from "../utils/specialtyUi";

describe("TASK-13 dynamic specialty UI", () => {
  it("hides specialty selection in single-specialty mode", () => {
    expect(shouldShowSpecialtySelector("single")).toBe(false);
    expect(shouldShowSpecialtySelector("multi")).toBe(true);
    expect(shouldShowSpecialtySelector("single", 2)).toBe(true);
  });

  it("uses the requested localized name without a static list", () => {
    expect(
      getSpecialtyDisplayName({
        name: { fr: "Premier", en: "First", ar: "الأول" },
      }, "ar")
    ).toBe("الأول");
  });
});
