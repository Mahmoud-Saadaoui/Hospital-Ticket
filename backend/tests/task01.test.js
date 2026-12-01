const {
  buildDuplicateReport,
  sampleData,
} = require("../migrations/task01-inventory-report");

describe("TASK-01 inventory and duplicate report", () => {
  it("reports duplicates, orphans, invalid dates, slots, and barcodes without writes", () => {
    const report = buildDuplicateReport(sampleData);

    expect(report.migrationId).toBe("TASK-01");
    expect(report.mode).toBe("dry-run");
    expect(report.writesPerformed).toBe(0);
    expect(report.duplicates.users.email).toHaveLength(1);
    expect(report.duplicates.doctors.email).toHaveLength(1);
    expect(report.duplicates.crossCollection.email).toHaveLength(0);
    expect(report.duplicates.specialties).toHaveLength(1);
    expect(report.duplicates.barcodes).toHaveLength(1);
    expect(report.orphans.appointmentsWithMissingDoctor).toHaveLength(1);
    expect(report.orphans.appointmentsWithMissingPatient).toHaveLength(1);
    expect(report.invalidDates).toHaveLength(1);
  });

  it("normalizes cross-collection email conflicts", () => {
    const report = buildDuplicateReport({
      users: [{ _id: "user-1", email: "Shared@Example.com" }],
      doctors: [{ _id: "doctor-1", email: "shared@example.com" }],
      appointments: [],
    });

    expect(report.duplicates.crossCollection.email).toEqual([
      {
        value: "shared@example.com",
        owners: [
          { type: "User", id: "user-1" },
          { type: "Doctor", id: "doctor-1" },
        ],
      },
    ]);
  });
});
