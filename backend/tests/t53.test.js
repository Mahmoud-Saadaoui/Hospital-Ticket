const fs = require("fs");
const os = require("os");
const path = require("path");
const request = require("supertest");
const { createApp } = require("../app");
const { APP_VERSION } = require("../utils/version");
const { checkRelease } = require("../scripts/checkRelease");

const ROOT = path.resolve(__dirname, "..", "..");

const makeRepo = ({ backend = "1.2.3", frontend = "1.2.3", changelog = "## [1.2.3] - 2027-01-15\n" } = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "t53-"));
  for (const [dir, version] of [["backend", backend], ["frontend", frontend]]) {
    fs.mkdirSync(path.join(root, dir));
    fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ version }));
  }
  fs.writeFileSync(path.join(root, "CHANGELOG.md"), `# Changelog\n\n${changelog}`);
  return root;
};

describe("T53 version", () => {
  it("GET /health returns the package.json version", async () => {
    const res = await request(createApp()).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "success", data: { status: "ok", version: APP_VERSION } });
    expect(APP_VERSION).toBe(require("../package.json").version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("backend and frontend package.json agree and CHANGELOG.md has a section for the version", () => {
    const frontend = JSON.parse(fs.readFileSync(path.join(ROOT, "frontend", "package.json"), "utf8"));
    expect(frontend.version).toBe(APP_VERSION);
    const changelog = fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8");
    expect(changelog).toContain(`## [${APP_VERSION}]`);
  });
});

describe("T53 release check", () => {
  it("accepts a tag that matches both package.json files and a dated CHANGELOG section", () => {
    expect(checkRelease("v1.2.3", { root: makeRepo() })).toEqual([]);
  });

  it("rejects a tag that is not vX.Y.Z", () => {
    const root = makeRepo();
    for (const tag of ["1.2.3", "v1.2", "v1.2.3-rc1", "release", undefined]) {
      expect(checkRelease(tag, { root })).toEqual([`tag "${tag}" is not vX.Y.Z`]);
    }
  });

  it("rejects a tag that differs from a package.json version", () => {
    const errors = checkRelease("v1.2.3", { root: makeRepo({ frontend: "1.2.2" }) });
    expect(errors).toEqual(["frontend/package.json version is 1.2.2, tag is v1.2.3"]);
  });

  it("rejects a missing or undated CHANGELOG section", () => {
    for (const changelog of ["## [1.2.4] - 2027-01-15\n", "## [1.2.3] - Unreleased\n", "## [1.2.30] - 2027-01-15\n"]) {
      expect(checkRelease("v1.2.3", { root: makeRepo({ changelog }) })).toEqual([
        'CHANGELOG.md has no "## [1.2.3] - YYYY-MM-DD" section',
      ]);
    }
  });
});
