const mongoose = require("mongoose");
const {
  contactEntries,
} = require("../services/contactRegistryService");

const buildContactBackfillPlan = ({ users = [], doctors = [] }) => {
  const entries = [
    ...users.flatMap((user) =>
      contactEntries({
        ownerType: "User",
        ownerId: user._id,
        email: user.email,
        phone: user.phone,
      })
    ),
    ...doctors.flatMap((doctor) =>
      contactEntries({
        ownerType: "Doctor",
        ownerId: doctor._id,
        email: doctor.email,
        phone: doctor.phone,
      })
    ),
  ];

  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.kind}:${entry.normalizedValue}`;
    const owners = groups.get(key) || [];
    owners.push({
      ownerType: entry.ownerType,
      ownerId: String(entry.ownerId),
    });
    groups.set(key, owners);
  }

  const conflicts = [...groups.entries()]
    .filter(([, owners]) => owners.length > 1)
    .map(([key, owners]) => ({ key, owners }));

  return {
    entries,
    conflicts,
    writesPerformed: 0,
  };
};

const parseArgs = (argv) => ({
  dryRun: argv.includes("--dry-run"),
  sample: argv.includes("--sample"),
  uri:
    argv.indexOf("--uri") >= 0
      ? argv[argv.indexOf("--uri") + 1]
      : process.env.DATABASE_URI,
});

const readSource = async (uri) => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;
  const [users, doctors] = await Promise.all([
    db.collection("users").find({}).project({ _id: 1, email: 1, phone: 1 }).toArray(),
    db
      .collection("doctors")
      .find({})
      .project({ _id: 1, email: 1, phone: 1 })
      .toArray(),
  ]);
  return { users, doctors };
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  if (!options.dryRun) {
    throw new Error("TASK-06 backfill is preview-only; pass --dry-run.");
  }

  const source = options.sample
    ? {
        users: [{ _id: "user-sample-1", email: "user@example.com" }],
        doctors: [
          {
            _id: "doctor-sample-1",
            email: "doctor@example.com",
            phone: "+21670123456",
          },
        ],
      }
    : await readSource(options.uri);

  process.stdout.write(
    `${JSON.stringify(
      {
        migrationId: "TASK-06",
        mode: "dry-run",
        ...buildContactBackfillPlan(source),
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
    process.stderr.write(`TASK-06 dry-run failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { buildContactBackfillPlan };
