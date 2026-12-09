const Specialty = require("../models/Specialty");
const {
  resolveActiveSpecialty,
} = require("../services/specialtyService");

describe("TASK-12 doctor specialty resolution", () => {
  it("resolves one active specialty and rejects inactive specialties", async () => {
    const specialty = await Specialty.create({
      key: "cardiology",
      name: { fr: "Cardiologie", en: "Cardiology", ar: "أمراض القلب" },
    });

    await expect(resolveActiveSpecialty(specialty._id)).resolves.toMatchObject({
      _id: specialty._id,
    });

    specialty.active = false;
    await specialty.save();
    await expect(resolveActiveSpecialty(specialty._id)).rejects.toMatchObject({
      code: "SPECIALTY_INACTIVE",
    });
  });

});
