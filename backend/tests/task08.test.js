const User = require("../models/User");
const {
  buildCompatibilityPreview,
} = require("../migrations/task08-auth-compatibility");

describe("TASK-08 pilot authentication compatibility", () => {
  it("defaults existing-compatible accounts to verified email and preserves admin mapping", () => {
    const preview = buildCompatibilityPreview([
      { _id: "user-1", isAdmin: false },
      { _id: "admin-1", isAdmin: true },
    ]);

    expect(preview).toEqual([
      { id: "user-1", emailVerified: true, legacyIsAdmin: false },
      { id: "admin-1", emailVerified: true, legacyIsAdmin: true },
    ]);
  });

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
