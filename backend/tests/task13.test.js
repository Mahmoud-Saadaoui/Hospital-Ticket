const Specialty = require("../models/Specialty");
const { listSpecialties, resolveActiveSpecialty } = require("../services/specialtyService");

describe("TASK-13 dynamic specialties", () => {
  it("returns only active specialties in display order", async () => {
    await Specialty.create([
      {
        key: "later",
        displayOrder: 2,
        name: { fr: "Plus tard", en: "Later", ar: "لاحقاً" },
      },
      {
        key: "hidden",
        displayOrder: 0,
        active: false,
        name: { fr: "Masqué", en: "Hidden", ar: "مخفي" },
      },
      {
        key: "first",
        displayOrder: 1,
        name: { fr: "Premier", en: "First", ar: "الأول" },
      },
    ]);

    const specialties = await listSpecialties({ activeOnly: true });
    expect(specialties.map(({ key }) => key)).toEqual(["first", "later"]);
  });

  it("does not allow inactive specialties to be used for a doctor", async () => {
    const specialty = await Specialty.create({
      key: "inactive",
      active: false,
      name: { fr: "Inactif", en: "Inactive", ar: "غير نشط" },
    });

    await expect(resolveActiveSpecialty(specialty._id)).rejects.toMatchObject({
      code: "SPECIALTY_INACTIVE",
    });
  });
});
