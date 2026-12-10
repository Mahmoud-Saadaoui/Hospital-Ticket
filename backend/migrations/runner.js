#!/usr/bin/env node
// Migrations runner (T48): `npm run migrate`.
// Files are `NNNN-name.js` in this folder and export `up({ connection, mongoose })`.
// Each `up()` must be idempotent. Applied migrations are recorded in the
// `schema_migrations` collection (`_id` = file name), so a rerun skips them.
// Migrations run in file-name order; the first failure stops the run, is not
// recorded, and makes the command exit with code 1.
const fs = require("node:fs");
const path = require("node:path");
const { safeErrorMetadata } = require("../utils/apiError");

const MIGRATIONS_COLLECTION = "schema_migrations";
const MIGRATIONS_DIR = __dirname;
const FILE_PATTERN = /^(\d{4})-[a-z0-9-]+\.js$/;

class MigrationError extends Error {
  constructor(message, { migration, cause } = {}) {
    super(message);
    this.name = "MigrationError";
    this.migration = migration;
    this.cause = cause;
  }
}

// Returns [{ name, up }] sorted by number. Rejects duplicate numbers and files
// without an `up` function, so a typo cannot silently skip a migration.
const loadMigrations = (dir = MIGRATIONS_DIR) => {
  const files = fs
    .readdirSync(dir)
    .filter((file) => FILE_PATTERN.test(file))
    .sort();
  const seen = new Map();
  return files.map((file) => {
    const number = file.match(FILE_PATTERN)[1];
    if (seen.has(number)) {
      throw new MigrationError(`Duplicate migration number ${number}: ${seen.get(number)} and ${file}`);
    }
    seen.set(number, file);
    const mod = require(path.join(dir, file));
    if (typeof mod.up !== "function") {
      throw new MigrationError(`Migration ${file} does not export an up() function`, { migration: file });
    }
    return { name: file.replace(/\.js$/, ""), up: mod.up };
  });
};

const appliedNames = async (connection) => {
  const docs = await connection
    .collection(MIGRATIONS_COLLECTION)
    .find({}, { projection: { _id: 1 } })
    .toArray();
  return new Set(docs.map((doc) => doc._id));
};

const pendingMigrations = async ({ connection, dir = MIGRATIONS_DIR }) => {
  const applied = await appliedNames(connection);
  return loadMigrations(dir).filter((migration) => !applied.has(migration.name));
};

const runMigrations = async ({ connection, dir = MIGRATIONS_DIR, log = () => {} }) => {
  const mongoose = require("mongoose");
  const pending = await pendingMigrations({ connection, dir });
  const collection = connection.collection(MIGRATIONS_COLLECTION);
  const applied = [];
  if (pending.length === 0) log("No pending migrations.");
  for (const migration of pending) {
    log(`Applying ${migration.name}...`);
    const startedAt = Date.now();
    try {
      await migration.up({ connection, mongoose });
    } catch (error) {
      throw new MigrationError(`Migration ${migration.name} failed`, { migration: migration.name, cause: error });
    }
    // A concurrent runner may have recorded it meanwhile: up() is idempotent,
    // so a duplicate key here is not a failure.
    await collection
      .insertOne({ _id: migration.name, appliedAt: new Date(), durationMs: Date.now() - startedAt })
      .catch((error) => {
        if (error.code !== 11000) throw error;
      });
    applied.push(migration.name);
    log(`Applied ${migration.name}.`);
  }
  return { applied };
};

// Called by server.js at start. Returns false when the server must not start:
// in production, pending migrations mean missing indexes (unique guards).
const checkPendingAtStart = async ({ connection, production, logger, dir = MIGRATIONS_DIR }) => {
  const pending = (await pendingMigrations({ connection, dir })).map((migration) => migration.name);
  if (pending.length === 0) return true;
  if (production) {
    logger.error("pending migrations: run `npm run migrate` before starting", { pending });
    return false;
  }
  logger.warn("pending migrations: run `npm run migrate`", { pending });
  return true;
};

// Testable entry point: no process.exit, no direct DB connection.
const runCli = async ({ connection, dir, log = console.log, logError = console.error }) => {
  try {
    const { applied } = await runMigrations({ connection, dir, log });
    log(`Done. ${applied.length} migration(s) applied.`);
    return 0;
  } catch (error) {
    // Errors are reduced to name/code: no connection string, no document values.
    if (error instanceof MigrationError) {
      logError(`Migrate failed. ${error.message}.`, error.cause ? safeErrorMetadata(error.cause) : "");
    } else {
      logError("Migrate failed.", safeErrorMetadata(error));
    }
    return 1;
  }
};

const main = async () => {
  require("dotenv").config();
  const mongoose = require("mongoose");
  try {
    if (!process.env.DATABASE_URI) {
      console.error("Migrate failed. DATABASE_URI is required.");
      return 1;
    }
    // Indexes are built by the baseline migration, not as a side effect of
    // loading the models.
    await mongoose.connect(process.env.DATABASE_URI, { autoIndex: false });
    return await runCli({ connection: mongoose.connection });
  } catch (error) {
    console.error("Migrate failed.", safeErrorMetadata(error));
    return 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
};

if (require.main === module) {
  main().then((code) => process.exit(code));
}

module.exports = {
  MIGRATIONS_COLLECTION,
  MigrationError,
  checkPendingAtStart,
  loadMigrations,
  pendingMigrations,
  runMigrations,
  runCli,
};
