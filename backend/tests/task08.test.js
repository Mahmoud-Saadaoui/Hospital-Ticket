const User = require("../models/User");

describe("TASK-08 pilot authentication compatibility", () => {

  it("keeps password login fields and compatibility defaults on User", async () => {
    const user = await User.create({
      name: "Pilot User",
      email: "pilot@example.com",
      phone: "+21622123456",
      password: "hashed-value",
      isAdmin: true,
    });

    expect(user.emailVerified).toBe(true);
    expect(user.legacyIsAdmin).toBe(true);
    expect(user.password).toBe("hashed-value");
    expect(user.isAdmin).toBe(true);
  });
});
