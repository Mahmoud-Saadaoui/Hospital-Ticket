const mongoose = require("mongoose");
const Specialty = require("../models/Specialty");
const {
  resolveActiveSpecialty,
} = require("../services/specialtyService");
const { buildDoctorSpecialtyReport } = require("../scripts/migrateDoctorsSpecialty");

describe("TASK-12 doctor specialty migration", () => {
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

  it("reports unmapped and orphan legacy doctor values without writing", () => {
    const specialtyId = new mongoose.Types.ObjectId();
    const report = buildDoctorSpecialtyReport({
      doctors: [
        { _id: new mongoose.Types.ObjectId(), specialty: "Cardiology" },
        { _id: new mongoose.Types.ObjectId() },
        { _id: new mongoose.Types.ObjectId(), specialty: "Unknown" },
      ],
      specialties: [
        {
          _id: specialtyId,
          key: "cardiology",
          name: { en: "Cardiology" },
          active: true,
        },
      ],
    });

    expect(report.mapped).toEqual([{ doctorId: expect.any(String), specialtyId: specialtyId.toString() }]);
    expect(report.orphans).toHaveLength(1);
    expect(report.unmapped).toHaveLength(1);
  });
});
