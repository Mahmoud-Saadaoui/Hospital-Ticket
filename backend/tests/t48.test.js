const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const mongoose = require("mongoose");
const {
  MIGRATIONS_COLLECTION,
  MigrationError,
  checkPendingAtStart,
  loadMigrations,
  runMigrations,
  runCli,
} = require("../migrations/runner");
const { connectOptions } = require("../config/dbconnect");
const Appointment = require("../models/Appointment");

// Each fake migration appends its name to the `t48_calls` collection, so the
// tests can check order and how many times it ran.
const writeMigration = (dir, file, body) => fs.writeFileSync(path.join(dir, file), body);
const recordingMigration = (name, extra = "") => `
module.exports.up = async ({ connection }) => {
  ${extra}
  await connection.collection("t48_calls").insertOne({ name: ${JSON.stringify(name)}, at: Date.now() });
};
`;

const calls = async () =>
  (await mongoose.connection.collection("t48_calls").find({}).sort({ at: 1, _id: 1 }).toArray()).map((d) => d.name);
const recorded = async () =>
  (await mongoose.connection.collection(MIGRATIONS_COLLECTION).find({}).sort({ _id: 1 }).toArray()).map((d) => d._id);

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "t48-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("T48 migrations runner", () => {
  it("runs migrations in file order and records each in schema_migrations", async () => {
    writeMigration(dir, "0002-second.js", recordingMigration("0002-second"));
    writeMigration(dir, "0001-first.js", recordingMigration("0001-first"));
    writeMigration(dir, "0010-tenth.js", recordingMigration("0010-tenth"));
    writeMigration(dir, "README.md", "not a migration");

    const { applied } = await runMigrations({ connection: mongoose.connection, dir });

    expect(applied).toEqual(["0001-first", "0002-second", "0010-tenth"]);
    expect(await calls()).toEqual(["0001-first", "0002-second", "0010-tenth"]);
    expect(await recorded()).toEqual(["0001-first", "0002-second", "0010-tenth"]);
    const doc = await mongoose.connection.collection(MIGRATIONS_COLLECTION).findOne({ _id: "0001-first" });
    expect(doc.appliedAt).toBeInstanceOf(Date);
  });

  it("is safe to rerun: applied migrations are skipped, new ones run", async () => {
    writeMigration(dir, "0001-first.js", recordingMigration("0001-first"));
    await runMigrations({ connection: mongoose.connection, dir });

    const second = await runMigrations({ connection: mongoose.connection, dir });
    expect(second.applied).toEqual([]);

    writeMigration(dir, "0002-second.js", recordingMigration("0002-second"));
    const third = await runMigrations({ connection: mongoose.connection, dir });
    expect(third.applied).toEqual(["0002-second"]);
    expect(await calls()).toEqual(["0001-first", "0002-second"]);
  });

  it("stops at the first failure, does not record it, and skips later migrations", async () => {
    writeMigration(dir, "0001-first.js", recordingMigration("0001-first"));
    writeMigration(dir, "0002-broken.js", recordingMigration("0002-broken", 'throw new Error("boom");'));
    writeMigration(dir, "0003-third.js", recordingMigration("0003-third"));

    const error = await runMigrations({ connection: mongoose.connection, dir }).catch((e) => e);
    expect(error).toBeInstanceOf(MigrationError);
    expect(error.migration).toBe("0002-broken");
    expect(await calls()).toEqual(["0001-first"]);
    expect(await recorded()).toEqual(["0001-first"]);
  });

  it("the CLI returns 0 on success and 1 on failure", async () => {
    const out = [];
    const errors = [];
    writeMigration(dir, "0001-first.js", recordingMigration("0001-first"));
    const ok = await runCli({ connection: mongoose.connection, dir, log: (l) => out.push(l), logError: (...a) => errors.push(a) });
    expect(ok).toBe(0);
    expect(out.join("\n")).toContain("1 migration(s) applied");

    writeMigration(dir, "0002-broken.js", recordingMigration("0002-broken", 'throw new Error("boom");'));
    const failed = await runCli({ connection: mongoose.connection, dir, log: () => {}, logError: (...a) => errors.push(a) });
    expect(failed).toBe(1);
    expect(String(errors[0][0])).toContain("0002-broken");
  });

  it("rejects duplicate numbers and files without up()", () => {
    writeMigration(dir, "0001-a.js", recordingMigration("a"));
    writeMigration(dir, "0001-b.js", recordingMigration("b"));
    expect(() => loadMigrations(dir)).toThrow(/Duplicate migration number 0001/);

    fs.rmSync(path.join(dir, "0001-b.js"));
    writeMigration(dir, "0002-no-up.js", "module.exports = {};");
    expect(() => loadMigrations(dir)).toThrow(/does not export an up\(\) function/);
  });

  it("start check refuses production with pending migrations and only warns in development", async () => {
    writeMigration(dir, "0001-first.js", recordingMigration("0001-first"));
    const lines = [];
    const logger = { error: (msg) => lines.push(["error", msg]), warn: (msg) => lines.push(["warn", msg]) };

    expect(await checkPendingAtStart({ connection: mongoose.connection, production: true, logger, dir })).toBe(false);
    expect(await checkPendingAtStart({ connection: mongoose.connection, production: false, logger, dir })).toBe(true);
    expect(lines.map(([level]) => level)).toEqual(["error", "warn"]);

    await runMigrations({ connection: mongoose.connection, dir });
    expect(await checkPendingAtStart({ connection: mongoose.connection, production: true, logger, dir })).toBe(true);
  });

  it("production does not build indexes at app start", () => {
    expect(connectOptions({ NODE_ENV: "production" }).autoIndex).toBe(false);
    expect(connectOptions({ NODE_ENV: "development" }).autoIndex).toBe(true);
  });
});

describe("T48 baseline migration", () => {
  it("the real migrations folder loads, starting with the baseline", () => {
    expect(loadMigrations()[0].name).toBe("0001-baseline-indexes");
  });

  it("rebuilds a missing schema index and is safe to rerun", async () => {
    const { up } = require("../migrations/0001-baseline-indexes");
    const declared = Appointment.schema.indexes().length;
    expect(declared).toBeGreaterThan(0);

    await Appointment.collection.dropIndexes();
    expect((await Appointment.collection.indexes()).map((i) => i.name)).toEqual(["_id_"]);

    await up({ connection: mongoose.connection, mongoose });
    await up({ connection: mongoose.connection, mongoose });

    const after = await Appointment.collection.indexes();
    expect(after.length).toBe(declared + 1);
    expect(await Appointment.diffIndexes()).toEqual({ toDrop: [], toCreate: [] });
  });
});
