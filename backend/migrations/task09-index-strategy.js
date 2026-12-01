const mongoose = require("mongoose");

const parseMongoVersion = (version) => {
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(version || ""));
  if (!match) return null;

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3] || 0),
    raw: version,
  };
};

const selectIndexStrategy = (version) => {
  const parsed = parseMongoVersion(version);

  if (!parsed) {
    return {
      supported: false,
      strategy: "manual-review-required",
      reason: "Unable to parse MongoDB server version",
    };
  }

  if (parsed.major < 3 || (parsed.major === 3 && parsed.minor < 2)) {
    return {
      supported: false,
      strategy: "transactional-guard-no-partial-index",
      reason: "Partial indexes require MongoDB 3.2 or newer",
      version: parsed,
    };
  }

  return {
    supported: true,
    strategy: "equality-partial-occupiesSlot",
    version: parsed,
    reason:
      "Use equality partial filters for compatibility and avoid status $in predicates",
  };
};

const buildIndexPlan = (strategy) => ({
  strategy: strategy.strategy,
  applyNow: false,
  indexes:
    strategy.supported
      ? [
          {
            name: "appointment_active_doctor_slot",
            key: { doctorId: 1, appointmentDateUtc: 1 },
            unique: true,
            partialFilterExpression: { occupiesSlot: true },
            prerequisite: "TASK-24/TASK-25 appointment fields and duplicate approval",
          },
          {
            name: "appointment_active_patient_doctor_day",
            key: {
              patientProfileId: 1,
              doctorId: 1,
              clinicLocalDateKey: 1,
            },
            unique: true,
            partialFilterExpression: { occupiesSlot: true },
            prerequisite: "TASK-22/TASK-24 migration and duplicate approval",
          },
        ]
      : [],
});

const inspectMongoVersion = async (uri) => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const buildInfo = await mongoose.connection.db.admin().command({
    buildInfo: 1,
  });
  await mongoose.disconnect();
  return buildInfo.version;
};

const parseArgs = (argv) => ({
  dryRun: argv.includes("--dry-run"),
  sample: argv.includes("--sample"),
  version:
    argv.indexOf("--version") >= 0
      ? argv[argv.indexOf("--version") + 1]
      : undefined,
  uri:
    argv.indexOf("--uri") >= 0
      ? argv[argv.indexOf("--uri") + 1]
      : process.env.DATABASE_URI,
});

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  if (!options.dryRun) {
    throw new Error("TASK-09 is report-only; pass --dry-run.");
  }

  const version = options.sample
    ? "7.0.45"
    : options.version || (await inspectMongoVersion(options.uri));
  const strategy = selectIndexStrategy(version);

  process.stdout.write(
    `${JSON.stringify(
      {
        migrationId: "TASK-09",
        mode: "dry-run",
        writesPerformed: 0,
        serverVersion: version,
        ...strategy,
        indexPlan: buildIndexPlan(strategy),
      },
      null,
      2
    )}\n`
  );
};

if (require.main === module) {
  main().catch(async (error) => {
    await mongoose.disconnect().catch(() => {});
    process.stderr.write(`TASK-09 dry-run failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildIndexPlan,
  parseMongoVersion,
  selectIndexStrategy,
};
