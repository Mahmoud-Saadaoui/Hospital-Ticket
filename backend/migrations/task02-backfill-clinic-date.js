const mongoose = require("mongoose");
const { getClinicDateKey } = require("../utils/timezone");

const sampleAppointments = [
  {
    _id: "appointment-sample-1",
    appointmentDate: "2030-01-02T07:00:00.000Z",
  },
];

const buildBackfillPreview = (appointments = []) =>
  appointments.map((appointment) => ({
    id: String(appointment._id),
    appointmentDate: appointment.appointmentDate,
    clinicLocalDateKey: getClinicDateKey(appointment.appointmentDate),
  }));

const parseArgs = (argv) => ({
  dryRun: argv.includes("--dry-run"),
  sample: argv.includes("--sample"),
  uri:
    argv.indexOf("--uri") >= 0
      ? argv[argv.indexOf("--uri") + 1]
      : process.env.DATABASE_URI,
});

const readAppointments = async (uri) => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  return mongoose.connection.db
    .collection("appointments")
    .find({}, { projection: { _id: 1, appointmentDate: 1 } })
    .toArray();
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  if (!options.dryRun) {
    throw new Error("TASK-02 backfill is preview-only; pass --dry-run.");
  }

  const appointments = options.sample
    ? sampleAppointments
    : await readAppointments(options.uri);

  process.stdout.write(
    `${JSON.stringify(
      {
        migrationId: "TASK-02",
        mode: "dry-run",
        writesPerformed: 0,
        preview: buildBackfillPreview(appointments),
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
    process.stderr.write(`TASK-02 dry-run failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildBackfillPreview,
  sampleAppointments,
};
