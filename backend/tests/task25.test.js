const mongoose = require("mongoose");
const User = require("../models/User");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");

describe("TASK-25 equality partial appointment indexes", () => {
  let patientProfile;
  const doctorId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    await Appointment.syncIndexes();
  });

  beforeEach(async () => {
    const user = await User.create({
      name: "Booking patient",
      email: `booking-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    patientProfile = await PatientProfile.create({
      firstName: "Booking",
      lastName: "patient",
      userId: user._id,
      email: user.email,
    });
  });

  const appointment = (overrides = {}) => ({
    barcode: `HOSP-${new mongoose.Types.ObjectId()}`,
    doctor: doctorId,
    doctorId,
    patient: patientProfile.userId,
    patientProfileId: patientProfile._id,
    appointmentDate: new Date("2099-01-02T08:00:00.000Z"),
    appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
    clinicLocalDateKey: "2099-01-02",
    status: "booked",
    occupiesSlot: true,
    ...overrides,
  });

  it("allows rebooking a cancelled slot", async () => {
    await Appointment.create(appointment({ status: "cancelled", occupiesSlot: false }));
    await expect(Appointment.create(appointment())).resolves.toBeTruthy();
  });

  it("rejects the same active patient/doctor/day and the same active slot", async () => {
    await Appointment.create(appointment());
    await expect(Appointment.create(appointment())).rejects.toMatchObject({ code: 11000 });
    await expect(
      Appointment.create(appointment({
        patientProfileId: new mongoose.Types.ObjectId(),
        patient: new mongoose.Types.ObjectId(),
      }))
    ).rejects.toMatchObject({ code: 11000 });
  });

  it("exposes the two equality partial unique indexes", async () => {
    const indexes = await Appointment.collection.indexes();
    expect(indexes).toEqual(expect.arrayContaining([
      expect.objectContaining({
        unique: true,
        partialFilterExpression: { occupiesSlot: true },
        key: { doctorId: 1, appointmentDateUtc: 1 },
      }),
      expect.objectContaining({
        unique: true,
        partialFilterExpression: { occupiesSlot: true },
        key: { patientProfileId: 1, doctorId: 1, clinicLocalDateKey: 1 },
      }),
    ]));
  });
});
