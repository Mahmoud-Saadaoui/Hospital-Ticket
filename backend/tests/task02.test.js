const {
  clinicLocalToUtc,
  getClinicDateKey,
  getClinicDayBounds,
  getClinicParts,
  isValidClinicSlot,
} = require("../utils/timezone");

const TZ = "Africa/Tunis";

describe("TASK-02 clinic timezone utilities", () => {
  it("converts Tunis local opening and last slots to UTC", () => {
    const opening = clinicLocalToUtc({
      year: 2030,
      month: 1,
      day: 2,
      hour: 8,
      minute: 0,
    }, TZ);
    const lastSlot = clinicLocalToUtc({
      year: 2030,
      month: 1,
      day: 2,
      hour: 15,
      minute: 30,
    }, TZ);

    expect(getClinicParts(opening, TZ)).toMatchObject({
      year: 2030,
      month: 1,
      day: 2,
      hour: 8,
      minute: 0,
    });
    expect(getClinicParts(lastSlot, TZ)).toMatchObject({
      year: 2030,
      month: 1,
      day: 2,
      hour: 15,
      minute: 30,
    });
  });

  it("validates clinic-local slots and rejects 16:00, quarter-hours, and seconds", () => {
    expect(
      isValidClinicSlot(
        clinicLocalToUtc({
          year: 2030,
          month: 1,
          day: 2,
          hour: 8,
          minute: 0,
        }, TZ),
        TZ
      )
    ).toBe(true);
    expect(
      isValidClinicSlot(
        clinicLocalToUtc({
          year: 2030,
          month: 1,
          day: 2,
          hour: 16,
          minute: 0,
        }, TZ),
        TZ
      )
    ).toBe(false);
    expect(
      isValidClinicSlot(
        clinicLocalToUtc({
          year: 2030,
          month: 1,
          day: 2,
          hour: 8,
          minute: 15,
        }, TZ),
        TZ
      )
    ).toBe(false);
    expect(isValidClinicSlot(new Date("2030-01-02T08:00:01.000Z"), TZ)).toBe(false);
  });

  it("uses Africa/Tunis for clinic-day boundaries and date keys", () => {
    const instant = new Date("2030-01-02T00:30:00.000Z");
    const bounds = getClinicDayBounds(instant, TZ);

    expect(getClinicDateKey(instant, TZ)).toBe("2030-01-02");
    expect(getClinicDateKey(bounds.start, TZ)).toBe("2030-01-02");
    expect(getClinicDateKey(new Date(bounds.end.getTime() - 1), TZ)).toBe(
      "2030-01-02"
    );
    expect(getClinicDateKey(bounds.end, TZ)).toBe("2030-01-03");
  });
});
