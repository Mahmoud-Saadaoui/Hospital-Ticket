const User = require("../models/User");
const { register } = require("../controller/authcontroller");

describe("TASK-08 pilot authentication compatibility", () => {

  it("keeps password login fields and compatibility defaults on User", async () => {
    const user = await User.create({
      name: "Pilot User",
      email: "pilot@example.com",
      phone: "+21622123456",
      password: "hashed-value",
      isAdmin: true,
    });

    // Model default stays false; register() sets true until T35 adds verification.
    expect(user.emailVerified).toBe(false);
    expect(user.legacyIsAdmin).toBe(true);
    expect(user.password).toBe("hashed-value");
    expect(user.isAdmin).toBe(true);
  });

  it("register marks the new patient as verified until T35", async () => {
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
        },
      },
      res,
      (error) => {
        throw error;
      }
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.data.emailVerified).toBe(true);
    const stored = await User.findOne({ email: "new-patient@example.com" });
    expect(stored.emailVerified).toBe(true);
  });
});
