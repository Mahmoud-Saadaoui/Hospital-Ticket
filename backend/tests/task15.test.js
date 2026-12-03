const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const ClinicConfig = require("../models/ClinicConfig");
const {
  loadCurrentUser,
  resolveUserRoles,
  resolveUserScope,
} = require("../services/scopeService");
const { buildRoleMigrationReport } = require("../scripts/migrateUserRoles");
const verifyJWT = require("../middleware/verifyJWT");

describe("TASK-15 roles and specialty scopes", () => {
  it("loads the current role from the database, not a stale JWT claim", async () => {
    const user = await User.create({
      name: "Current user",
      email: `role-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21622123456",
      password: "hashed",
      isAdmin: true,
      roles: ["admin"],
    });

    await expect(loadCurrentUser(user._id)).resolves.toMatchObject({
      roles: ["admin"],
    });

    process.env.ACCESS_TOKEN_SECRET = "task15-test-secret";
    const token = jwt.sign(
      { userInfo: { id: user._id.toString(), isAdmin: false } },
      process.env.ACCESS_TOKEN_SECRET
    );
    const request = { headers: { authorization: `Bearer ${token}` } };
    await new Promise((resolve, reject) =>
      verifyJWT(request, {
        status: () => ({ json: reject }),
      }, (error) => {
        if (error) reject(error);
        else resolve();
      })
    );
    expect(request.isAdmin).toBe(true);
  });

  it("maps legacy isAdmin accounts to the admin role", () => {
    expect(resolveUserRoles({ isAdmin: true, roles: ["patient"] })).toEqual([
      "patient",
      "admin",
    ]);
  });

  it("limits multi-specialty staff to assigned specialties", async () => {
    const first = new mongoose.Types.ObjectId();
    const second = new mongoose.Types.ObjectId();
    const user = await User.create({
      name: "Scoped user",
      email: `scope-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21622123457",
      password: "hashed",
      roles: ["staff"],
      specialtyIds: [first],
    });
    await ClinicConfig.create({ specialtyMode: "multi" });

    const scope = await resolveUserScope(user);
    expect(scope.specialtyIds).toEqual([first.toString()]);
    expect(scope.allSpecialties).toBe(false);
    expect(scope.canAccessSpecialty(first)).toBe(true);
    expect(scope.canAccessSpecialty(second)).toBe(false);
  });

  it("gives staff all specialties in single mode", async () => {
    const user = {
      roles: ["staff"],
      specialtyIds: [new mongoose.Types.ObjectId()],
    };
    await ClinicConfig.create({ specialtyMode: "single" });

    const scope = await resolveUserScope(user);
    expect(scope.allSpecialties).toBe(true);
    expect(scope.canAccessSpecialty(new mongoose.Types.ObjectId())).toBe(true);
  });

  it("reports legacy role mappings without writing", () => {
    const report = buildRoleMigrationReport([
      { _id: new mongoose.Types.ObjectId(), isAdmin: true },
      { _id: new mongoose.Types.ObjectId(), isAdmin: false },
      { _id: new mongoose.Types.ObjectId(), isAdmin: false, roles: ["staff"] },
    ]);

    expect(report.mappings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ roles: ["admin"] }),
        expect.objectContaining({ roles: ["patient"] }),
      ])
    );
    expect(report.ambiguous).toHaveLength(1);
  });
});
