const mongoose = require("mongoose");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
const PatientProfile = require("../models/PatientProfile");
const { deactivateUser } = require("../services/userService");
const { loadCurrentUser } = require("../services/scopeService");

describe("TASK-19 user deactivation", () => {
  it("keeps appointment history linked while deactivating the user", async () => {
    const user = await User.create({
      name: "Account holder",
      email: `inactive-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
      roles: ["patient"],
    });
    const profile = await PatientProfile.create({ firstName: "Account", userId: user._id });
    const appointment = await Appointment.create({
      barcodeToken: `T19-${new mongoose.Types.ObjectId()}`,
      doctorId: new mongoose.Types.ObjectId(),
      patientProfileId: profile._id,
      appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
    });

    const deactivated = await deactivateUser(user._id);
    expect(deactivated.isActive).toBe(false);
    await expect(User.findById(user._id)).resolves.toMatchObject({
      _id: user._id,
      isActive: false,
    });
    await expect(Appointment.findById(appointment._id)).resolves.toMatchObject({
      patientProfileId: profile._id,
    });
    await expect(PatientProfile.findById(profile._id)).resolves.toMatchObject({
      userId: user._id,
    });
    await expect(loadCurrentUser(user._id)).resolves.toBeNull();
  });
});
