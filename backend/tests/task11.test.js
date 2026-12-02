const mongoose = require("mongoose");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const {
  createSpecialty,
  listSpecialties,
  setSpecialtyMode,
} = require("../services/specialtyService");
const { seedSpecialties } = require("../scripts/seedSpecialties");

describe("TASK-11 specialties and clinic mode", () => {
  const names = { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" };

  it("creates specialties with normalized unique keys and orders active results", async () => {
    await createSpecialty({ name: names, key: " Cardiology ", displayOrder: 2 });
    await createSpecialty({
      name: { fr: "أسنان", en: "Dental", ar: "Dentisterie" },
      key: "dental",
      displayOrder: 1,
      active: false,
    });
    await expect(
      createSpecialty({ name: names, key: "CARDIOLOGY", displayOrder: 3 })
    ).rejects.toMatchObject({ code: 11000 });
    expect(await listSpecialties({ activeOnly: true })).toHaveLength(1);
  });

  it("allows single to multi, but only allows multi to single with at most one active specialty", async () => {
    await createSpecialty({ name: names, key: "cardiology" });
    await createSpecialty({
      name: { fr: "Dentisterie", en: "Dental", ar: "طب الأسنان" },
      key: "dental",
    });
    await expect(setSpecialtyMode("multi")).resolves.toMatchObject({ specialtyMode: "multi" });
    await expect(setSpecialtyMode("single")).rejects.toMatchObject({
      code: "SPECIALTY_MODE_INVALID",
    });
    await Specialty.updateOne({ key: "dental" }, { active: false });
    await expect(setSpecialtyMode("single")).resolves.toMatchObject({ specialtyMode: "single" });
    expect(await ClinicConfig.countDocuments()).toBe(1);
  });

  it("provides a dry-run seed and refuses an apply", async () => {
    await expect(seedSpecialties({ dryRun: false })).rejects.toThrow("dry-run only");
    await expect(seedSpecialties()).resolves.toMatchObject({ dryRun: true, existingSpecialties: 0 });
  });

  it("rejects incomplete translations", async () => {
    await expect(
      createSpecialty({ name: { en: "Dental" }, key: "dental" })
    ).rejects.toMatchObject({ code: "SPECIALTY_REQUIRED_TRANSLATION" });
  });
});
