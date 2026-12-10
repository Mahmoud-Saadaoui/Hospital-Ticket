const User = require("../models/User");
const { register } = require("../controller/authcontroller");

describe("TASK-08 pilot authentication compatibility", () => {

  it("keeps password login fields and defaults a user without roles to patient", async () => {
    const user = await User.create({
      name: "Pilot User",
      email: "pilot@example.com",
      phone: "+21622123456",
      password: "hashed-value",
    });

    // Model default stays false; T35 verifies patients by email.
    expect(user.emailVerified).toBe(false);
    expect(user.password).toBe("hashed-value");
    expect(user.roles).toEqual(["patient"]);
  });

  it("has no legacy admin, password-reset, or photo fields", () => {
    for (const path of [
      "isAdmin",
      "legacyIsAdmin",
      "passwordResetCode",
      "passwordResetExpires",
      "passwordResetVerified",
      "profilePhoto",
    ]) {
      expect(User.schema.path(path)).toBeUndefined();
    }
  });

  it("register leaves the new patient unverified (T35)", async () => {
    process.env.ACCESS_TOKEN_SECRET = "task08-test-secret";
    const res = {
      statusCode: 200,
      body: null,
      cookie() {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    await register(
      {
        body: {
          name: "New Patient",
          email: "new-patient@example.com",
          phone: "+21622654321",
          password: "Secret123!",
          acceptPrivacy: true,
        },
      },
      res,
      (error) => {
        throw error;
      }
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.data.emailVerified).toBe(false);
    const stored = await User.findOne({ email: "new-patient@example.com" });
    expect(stored.emailVerified).toBe(false);
  });
});
