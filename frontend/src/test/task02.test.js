import { describe, expect, it } from "vitest";
import {
  clinicLocalToUtc,
  getClinicDateKey,
  getClinicParts,
} from "../utils/date";
import { getAppointmentSlots } from "../utils/appointmentSlots";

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

  it("generates 16 clinic-local slots independent of browser timezone", () => {
    const slots = getAppointmentSlots(
      "2030-01-02",
      new Date("2030-01-01T00:00:00.000Z"),
      "ar"
    );

    expect(slots).toHaveLength(16);
    expect(getClinicDateKey(slots[0].date)).toBe("2030-01-02");
    expect(getClinicParts(slots[0].date)).toMatchObject({
      hour: 8,
      minute: 0,
    });
    expect(getClinicParts(slots.at(-1).date)).toMatchObject({
      hour: 15,
      minute: 30,
    });
  });
});
