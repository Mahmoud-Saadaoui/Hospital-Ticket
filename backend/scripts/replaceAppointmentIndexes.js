const Appointment = require("../models/Appointment");

const INDEX_PLAN = {
  drop: { doctor: 1, appointmentDate: 1 },
  create: [
    {
      key: { doctorId: 1, appointmentDateUtc: 1 },
      unique: true,
      partialFilterExpression: { occupiesSlot: true },
    },
    {
      key: { patientProfileId: 1, doctorId: 1, clinicLocalDateKey: 1 },
      unique: true,
      partialFilterExpression: { occupiesSlot: true },
    },
  ],
};

const replaceAppointmentIndexes = async ({ dryRun = true } = {}) => {
  if (!dryRun) {
    throw new Error("This index migration is dry-run only; no data was changed");
  }
  const existingIndexes = await Appointment.collection.indexes();
  return {
    dryRun: true,
    existingIndexes: existingIndexes.map(({ name, key, unique }) => ({
      name,
      key,
      unique: Boolean(unique),
    })),
    plan: INDEX_PLAN,
  };
};

if (require.main === module) {
  if (process.argv.includes("--apply")) {
    console.error("Refusing to apply appointment index migration; use --dry-run only.");
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      dryRun: true,
      plan: INDEX_PLAN,
      note: "No database was connected; no data was changed.",
    }));
  }
}

module.exports = { INDEX_PLAN, replaceAppointmentIndexes };
