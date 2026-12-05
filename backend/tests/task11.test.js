const mongoose = require("mongoose");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const {
  createSpecialty,
  listSpecialties,
  updateSpecialty,
  deleteSpecialty,
  syncSpecialtyMode,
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

  it("derives the clinic mode from the number of active specialties", async () => {
    const getConfig = () => ClinicConfig.findOne({ singletonKey: "default" }).lean();
    const cardiology = await createSpecialty({ name: names, key: "cardiology" });
    expect(await getConfig()).toMatchObject({
      specialtyMode: "single",
      defaultSpecialtyId: cardiology._id,
    });

    const dental = await createSpecialty({
      name: { fr: "Dentisterie", en: "Dental", ar: "طب الأسنان" },
      key: "dental",
    });
    expect(await getConfig()).toMatchObject({ specialtyMode: "multi", defaultSpecialtyId: null });

    await updateSpecialty(dental._id, { active: false });
    expect(await getConfig()).toMatchObject({
      specialtyMode: "single",
      defaultSpecialtyId: cardiology._id,
    });

    await updateSpecialty(dental._id, { active: true });
    expect((await getConfig()).specialtyMode).toBe("multi");

    await updateSpecialty(dental._id, { active: false });
    await deleteSpecialty(dental._id);
    expect((await getConfig()).specialtyMode).toBe("single");
    expect(await ClinicConfig.countDocuments()).toBe(1);
  });

  it("creating an inactive specialty does not switch to multi", async () => {
    await createSpecialty({ name: names, key: "cardiology" });
    await createSpecialty({
      name: { fr: "Dentisterie", en: "Dental", ar: "طب الأسنان" },
      key: "dental",
      active: false,
    });
    expect((await ClinicConfig.findOne().lean()).specialtyMode).toBe("single");
  });

  it("heals an inconsistent stored mode", async () => {
    await Specialty.create([
      { name: names, key: "cardiology", active: true },
      { name: { fr: "Dentisterie", en: "Dental", ar: "طب الأسنان" }, key: "dental", active: true },
    ]);
    await ClinicConfig.create({ specialtyMode: "single" });
    await expect(syncSpecialtyMode()).resolves.toMatchObject({ specialtyMode: "multi" });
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
