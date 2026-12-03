import { describe, expect, it } from "vitest";
import { getRoleLabel, hasRole } from "../utils/roles";

describe("TASK-15 frontend roles", () => {
  const user = { roles: ["staff"], specialtyIds: ["specialty-1"] };

  it("exposes role helpers without trusting a legacy boolean", () => {
    expect(hasRole(user, "staff")).toBe(true);
    expect(hasRole(user, "admin")).toBe(false);
  });

  it.each([
    ["fr", "Personnel"],
    ["en", "Staff"],
    ["ar", "موظف"],
  ])("has a translated %s role label", (locale, expected) => {
    const translations = {
      fr: { "roles.staff": "Personnel" },
      en: { "roles.staff": "Staff" },
      ar: { "roles.staff": "موظف" },
    };
    expect(getRoleLabel("staff", (key) => translations[locale][key])).toBe(expected);
  });
});
