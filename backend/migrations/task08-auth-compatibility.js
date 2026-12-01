const mongoose = require("mongoose");

const buildCompatibilityPreview = (users = []) =>
  users.map((user) => ({
    id: String(user._id),
    emailVerified: true,
    legacyIsAdmin: user.isAdmin === true,
  }));

const parseArgs = (argv) => ({
  dryRun: argv.includes("--dry-run"),
  sample: argv.includes("--sample"),
  uri:
    argv.indexOf("--uri") >= 0
      ? argv[argv.indexOf("--uri") + 1]
      : process.env.DATABASE_URI,
});

const readUsers = async (uri) => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  return mongoose.connection.db
    .collection("users")
    .find({})
    .project({ _id: 1, isAdmin: 1 })
    .toArray();
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  if (!options.dryRun) {
    throw new Error("TASK-08 migration is preview-only; pass --dry-run.");
  }

  const users = options.sample
    ? [
        { _id: "user-sample-1", isAdmin: false },
        { _id: "admin-sample-1", isAdmin: true },
      ]
    : await readUsers(options.uri);

  process.stdout.write(
    `${JSON.stringify(
      {
        migrationId: "TASK-08",
        mode: "dry-run",
        writesPerformed: 0,
        preview: buildCompatibilityPreview(users),
      },
      null,
      2
    )}\n`
  );

  if (!options.sample) {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  main().catch(async (error) => {
    await mongoose.disconnect().catch(() => {});
    process.stderr.write(`TASK-08 dry-run failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { buildCompatibilityPreview };
