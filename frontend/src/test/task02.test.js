import { describe, expect, it } from "vitest";
import { addDaysToDateKey, clinicLocalToUtc, getClinicParts } from "../utils/date";

describe("TASK-02 clinic timezone utilities", () => {
  it("creates a slot at the requested Tunis local time", () => {
    const slot = clinicLocalToUtc("2030-01-02", 8, 0);

    expect(getClinicParts(slot)).toMatchObject({
      year: 2030,
      month: 1,
      day: 2,
      hour: 8,
      minute: 0,
    });
  });

  it("adds calendar days to a clinic date key across month and year ends", () => {
    expect(addDaysToDateKey("2030-01-31", 1)).toBe("2030-02-01");
    expect(addDaysToDateKey("2030-12-25", 13)).toBe("2031-01-07");
    expect(addDaysToDateKey("2030-03-01", -1)).toBe("2030-02-28");
    expect(addDaysToDateKey("bad", 1)).toBeNull();
  });
});
