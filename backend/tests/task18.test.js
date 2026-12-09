const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const User = require("../models/User");
const { setStaffPassword } = require("../services/staffService");
const {
  changeUserPassword,
} = require("../services/passwordService");

describe("TASK-18 password reset and voluntary password change", () => {
  it("allows an admin reset and makes the old password unusable", async () => {
    const staff = await User.create({
      name: "Staff member",
      email: `staff-${new mongoose.Types.ObjectId()}@example.com`,
      password: await bcrypt.hash("OldPass1", 10),
      roles: ["staff"],
    });

    const reset = await setStaffPassword(staff._id, "NewPassword1");
    expect(reset.password).toBeUndefined();
    const stored = await User.findById(staff._id).select("+password");
    expect(await bcrypt.compare("OldPass1", stored.password)).toBe(false);
    expect(await bcrypt.compare("NewPassword1", stored.password)).toBe(true);
  });

  it("requires the current password for self-change", async () => {
    const user = await User.create({
      name: "Password user",
      email: `user-${new mongoose.Types.ObjectId()}@example.com`,
      password: await bcrypt.hash("Current1", 10),
      roles: ["patient"],
    });

    await expect(
      changeUserPassword(user._id, "Wrong1Password", "NextPassword1")
    ).rejects.toMatchObject({ code: "CURRENT_PASSWORD_INVALID" });
    await expect(
      changeUserPassword(user._id, "Current1", "weak")
    ).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
    const changed = await changeUserPassword(user._id, "Current1", "NextPassword1");
    expect(changed.password).toBeUndefined();

    const stored = await User.findById(user._id).select("+password");
    expect(await bcrypt.compare("Current1", stored.password)).toBe(false);
    expect(await bcrypt.compare("NextPassword1", stored.password)).toBe(true);
  });
});
