const User = require("../models/User");
const {
  buildNormalizedContactFields,
} = require("../services/identityService");

describe("TASK-05 normalized identity compatibility", () => {
  it("normalizes email and Tunisian phone without enforcing new uniqueness", () => {
    expect(
      buildNormalizedContactFields({
        email: "  PERSON@Example.COM ",
        phone: "22 123 456",
      })
    ).toEqual({
      email: "person@example.com",
      emailNormalized: "person@example.com",
      phone: "+21622123456",
      phoneNormalized: "+21622123456",
    });
  });

  it("keeps invalid phone input but records no normalized phone", () => {
    expect(
      buildNormalizedContactFields({
        email: "person@example.com",
        phone: "not-a-phone",
      })
    ).toEqual({
      email: "person@example.com",
      emailNormalized: "person@example.com",
      phone: "not-a-phone",
      phoneNormalized: null,
    });
  });

  it("populates normalized fields on create and compatibility update", async () => {
    const user = await User.create({
      name: "Test User",
      email: "Create@Example.com",
      phone: "22 123 456",
      password: "hashed-value",
    });

    expect(user.emailNormalized).toBe("create@example.com");
    expect(user.phoneNormalized).toBe("+21622123456");

    const updated = await User.findByIdAndUpdate(
      user._id,
      {
        $set: {
          email: "Update@Example.com",
          phone: "00216 23 123 456",
        },
      },
      { returnDocument: "after", runValidators: true }
    );

    expect(updated.emailNormalized).toBe("update@example.com");
    expect(updated.phoneNormalized).toBe("+21623123456");
  });
});
