const mongoose = require("mongoose");
const ClinicConfig = require("../models/ClinicConfig");
const requireRole = require("../middleware/requireRole");
const requireSpecialtyScope = require("../middleware/requireSpecialtyScope");

const response = () => {
  const result = { statusCode: null, body: null };
  result.status = (code) => {
    result.statusCode = code;
    return result;
  };
  result.json = (body) => {
    result.body = body;
    return result;
  };
  return result;
};

const run = (middleware, request) =>
  new Promise((resolve, reject) => {
    const res = response();
    let nextCalled = false;
    const next = (error) => {
      nextCalled = true;
      if (error) reject(error);
      else resolve(res);
    };
    Promise.resolve(middleware(request, res, next))
      .then(() => {
        if (!nextCalled) resolve(res);
      })
      .catch(reject);
  });

describe("TASK-16 reusable role and specialty middleware", () => {
  it.each([
    ["admin", ["admin"], true],
    ["staff", ["staff"], false],
    ["patient", ["patient"], false],
  ])("enforces admin access for %s", async (_name, roles, allowed) => {
    const result = await run(requireRole("admin"), { roles, user: { roles } });
    expect(result.statusCode === null).toBe(allowed);
    if (!allowed) expect(result.body.data.code).toBe("FORBIDDEN");
  });

  it("allows assigned staff specialty and rejects another specialty", async () => {
    await ClinicConfig.create({ specialtyMode: "multi" });
    const assigned = new mongoose.Types.ObjectId();
    const other = new mongoose.Types.ObjectId();
    const middleware = requireSpecialtyScope(() => assigned);
    const allowed = await run(middleware, {
      roles: ["staff"],
      user: { roles: ["staff"], specialtyIds: [assigned] },
    });
    expect(allowed.statusCode).toBe(null);

    const denied = await run(requireSpecialtyScope(() => other), {
      roles: ["staff"],
      user: { roles: ["staff"], specialtyIds: [assigned] },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.body.data.code).toBe("SPECIALTY_OUT_OF_SCOPE");
  });

  it("allows staff all specialties in single mode and denies patients", async () => {
    await ClinicConfig.create({ specialtyMode: "single" });
    const specialtyId = new mongoose.Types.ObjectId();
    const allowed = await run(requireSpecialtyScope(() => specialtyId), {
      roles: ["staff"],
      user: { roles: ["staff"], specialtyIds: [] },
    });
    expect(allowed.statusCode).toBe(null);

    const denied = await run(requireSpecialtyScope(() => specialtyId), {
      roles: ["patient"],
      user: { roles: ["patient"] },
    });
    expect(denied.statusCode).toBe(403);
  });
});
