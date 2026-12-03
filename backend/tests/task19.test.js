const mongoose = require("mongoose");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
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
    const appointment = await Appointment.create({
      barcode: `HOSP-${new mongoose.Types.ObjectId()}`,
      doctor: new mongoose.Types.ObjectId(),
      patient: user._id,
      appointmentDate: new Date("2099-01-02T08:00:00.000Z"),
    });

    const deactivated = await deactivateUser(user._id);
    expect(deactivated.isActive).toBe(false);
    await expect(User.findById(user._id)).resolves.toMatchObject({
      _id: user._id,
      isActive: false,
    });
    await expect(Appointment.findById(appointment._id)).resolves.toMatchObject({
      patient: user._id,
    });
    await expect(loadCurrentUser(user._id)).resolves.toBeNull();
  });
});
