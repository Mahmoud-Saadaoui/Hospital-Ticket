const {
  clinicLocalToUtc,
  getClinicDateKey,
  getClinicDayBounds,
  getClinicParts,
  isValidClinicSlot,
} = require("../utils/timezone");
const { buildBackfillPreview } = require("../migrations/task02-backfill-clinic-date");

describe("TASK-02 clinic timezone utilities", () => {
  it("converts Tunis local opening and last slots to UTC", () => {
    const opening = clinicLocalToUtc({
      year: 2030,
      month: 1,
      day: 2,
      hour: 8,
      minute: 0,
    });
    const lastSlot = clinicLocalToUtc({
      year: 2030,
      month: 1,
      day: 2,
      hour: 15,
      minute: 30,
    });

    expect(getClinicParts(opening)).toMatchObject({
      year: 2030,
      month: 1,
      day: 2,
      hour: 8,
      minute: 0,
    });
    expect(getClinicParts(lastSlot)).toMatchObject({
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
        })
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
        })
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
        })
      )
    ).toBe(false);
    expect(isValidClinicSlot(new Date("2030-01-02T08:00:01.000Z"))).toBe(false);
  });

  it("uses Africa/Tunis for clinic-day boundaries and date keys", () => {
    const instant = new Date("2030-01-02T00:30:00.000Z");
    const bounds = getClinicDayBounds(instant);

    expect(getClinicDateKey(instant)).toBe("2030-01-02");
    expect(getClinicDateKey(bounds.start)).toBe("2030-01-02");
    expect(getClinicDateKey(new Date(bounds.end.getTime() - 1))).toBe(
      "2030-01-02"
    );
    expect(getClinicDateKey(bounds.end)).toBe("2030-01-03");
  });

  it("previews the clinic-local date backfill without writes", () => {
    expect(
      buildBackfillPreview([
        {
          _id: "appointment-1",
          appointmentDate: "2030-01-02T07:00:00.000Z",
        },
      ])
    ).toEqual([
      {
        id: "appointment-1",
        appointmentDate: "2030-01-02T07:00:00.000Z",
        clinicLocalDateKey: "2030-01-02",
      },
    ]);
  });
});
