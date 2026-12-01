const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const { normalizePhone } = require("../utils/normalizePhone");

const MIGRATION_ID = "TASK-01";
const DEFAULT_PHONE_COUNTRY = "TN";

const sampleData = {
  users: [
    { _id: "user-1", email: "Alice@example.com", phone: "22 123 456" },
    { _id: "user-2", email: "alice@example.com", phone: "+21622123456" },
  ],
  doctors: [
    {
      _id: "doctor-1",
      email: "doctor@example.com",
      phone: "+21670123456",
      specialty: "Cardiology",
    },
    {
      _id: "doctor-2",
      email: "doctor@example.com",
      phone: "+21670123457",
      specialty: "Cardiology",
    },
  ],
  appointments: [
    {
      _id: "appointment-1",
      doctor: "doctor-1",
      patient: "user-1",
      appointmentDate: "2030-01-02T08:00:00.000Z",
      barcode: "HOSP-SAMPLE-1",
    },
    {
      _id: "appointment-2",
      doctor: "missing-doctor",
      patient: "missing-user",
      appointmentDate: "not-a-date",
      barcode: "HOSP-SAMPLE-1",
    },
  ],
  collections: {},
  indexes: {},
};

const idOf = (value) => String(value?._id ?? value);

const normalizeEmailValue = (value) =>
  typeof value === "string" && value.trim()
    ? value.trim().toLowerCase()
    : null;

const normalizePhoneValue = (value) => {
  if (typeof value !== "string" || !value.trim()) return null;
  return normalizePhone(value, DEFAULT_PHONE_COUNTRY);
};

const groupByNormalizedValue = (records, field, normalizer) => {
  const groups = new Map();
  const missing = [];

  for (const record of records) {
    const normalized = normalizer(record[field]);

    if (!normalized) {
      missing.push({ id: idOf(record), field });
      continue;
    }

    const ids = groups.get(normalized) || [];
    ids.push(idOf(record));
    groups.set(normalized, ids);
  }

  return {
    duplicates: [...groups.entries()]
      .filter(([, ids]) => ids.length > 1)
      .map(([value, ids]) => ({ value, ids })),
    missing,
  };
};

const buildDuplicateReport = ({
  users = [],
  doctors = [],
  appointments = [],
  collections = {},
  indexes = {},
  timezone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}) => {
  const userEmail = groupByNormalizedValue(users, "email", normalizeEmailValue);
  const userPhone = groupByNormalizedValue(users, "phone", normalizePhoneValue);
  const doctorEmail = groupByNormalizedValue(
    doctors,
    "email",
    normalizeEmailValue
  );
  const doctorPhone = groupByNormalizedValue(
    doctors,
    "phone",
    normalizePhoneValue
  );

  const crossCollection = (field, normalizer) => {
    const values = new Map();
    for (const [type, records] of [
      ["User", users],
      ["Doctor", doctors],
    ]) {
      for (const record of records) {
        const value = normalizer(record[field]);
        if (!value) continue;
        const owners = values.get(value) || [];
        owners.push({ type, id: idOf(record) });
        values.set(value, owners);
      }
    }

    return [...values.entries()]
      .filter(([, owners]) => new Set(owners.map((owner) => owner.type)).size > 1)
      .map(([value, owners]) => ({ value, owners }));
  };

  const doctorIds = new Set(doctors.map(idOf));
  const userIds = new Set(users.map(idOf));
  const specialtyGroups = new Map();
  const slotGroups = new Map();
  const barcodeGroups = new Map();
  const invalidDates = [];

  for (const doctor of doctors) {
    const specialty = doctor.specialty?.trim() || null;
    if (!specialty) continue;
    const ids = specialtyGroups.get(specialty) || [];
    ids.push(idOf(doctor));
    specialtyGroups.set(specialty, ids);
  }

  for (const appointment of appointments) {
    const appointmentId = idOf(appointment);
    const doctorId = idOf(appointment.doctor);
    const patientId = idOf(appointment.patient);
    const date = new Date(appointment.appointmentDate);

    if (Number.isNaN(date.getTime())) {
      invalidDates.push({ id: appointmentId });
    } else {
      const slot = `${doctorId}|${date.toISOString()}`;
      const ids = slotGroups.get(slot) || [];
      ids.push(appointmentId);
      slotGroups.set(slot, ids);
    }

    if (!doctorIds.has(doctorId) || !userIds.has(patientId)) {
      // Only identifiers and relationship types are reported; no patient payload
      // is copied into the inventory report.
    }

    if (typeof appointment.barcode === "string" && appointment.barcode.trim()) {
      const barcode = appointment.barcode.trim();
      const ids = barcodeGroups.get(barcode) || [];
      ids.push(appointmentId);
      barcodeGroups.set(barcode, ids);
    }
  }

  return {
    migrationId: MIGRATION_ID,
    mode: "dry-run",
    generatedAt: new Date().toISOString(),
    inventory: {
      collectionCounts: collections,
      indexes,
      timezone,
    },
    duplicates: {
      users: {
        email: userEmail.duplicates,
        phone: userPhone.duplicates,
      },
      doctors: {
        email: doctorEmail.duplicates,
        phone: doctorPhone.duplicates,
      },
      crossCollection: {
        email: crossCollection("email", normalizeEmailValue),
        phone: crossCollection("phone", normalizePhoneValue),
      },
      specialties: [...specialtyGroups.entries()]
        .filter(([, ids]) => ids.length > 1)
        .map(([value, ids]) => ({ value, ids })),
      slots: [...slotGroups.entries()]
        .filter(([, ids]) => ids.length > 1)
        .map(([value, ids]) => ({ value, ids })),
      barcodes: [...barcodeGroups.entries()]
        .filter(([, ids]) => ids.length > 1)
        .map(([value, ids]) => ({ value, ids })),
    },
    missing: {
      users: [...userEmail.missing, ...userPhone.missing],
      doctors: [...doctorEmail.missing, ...doctorPhone.missing],
    },
    orphans: {
      appointmentsWithMissingDoctor: appointments
        .filter((appointment) => !doctorIds.has(idOf(appointment.doctor)))
        .map((appointment) => ({ id: idOf(appointment), relation: "doctor" })),
      appointmentsWithMissingPatient: appointments
        .filter((appointment) => !userIds.has(idOf(appointment.patient)))
        .map((appointment) => ({ id: idOf(appointment), relation: "patient" })),
    },
    invalidDates,
    writesPerformed: 0,
  };
};

const readDatabase = async (uri) => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;
  const collectionInfos = await db.listCollections().toArray();
  const collections = {};
  const indexes = {};
  const records = {};

  for (const info of collectionInfos) {
    const collection = db.collection(info.name);
    collections[info.name] = await collection.countDocuments();
    indexes[info.name] = await collection.indexes();
  }

  for (const [name, aliases] of [
    ["users", ["users"]],
    ["doctors", ["doctors"]],
    ["appointments", ["appointments"]],
  ]) {
    const collectionName = aliases.find((alias) =>
      Object.prototype.hasOwnProperty.call(collections, alias)
    );
    records[name] = collectionName
      ? await db.collection(collectionName).find({}).toArray()
      : [];
  }

  return { ...records, collections, indexes };
};

const parseArgs = (argv) => ({
  dryRun: argv.includes("--dry-run"),
  sample: argv.includes("--sample"),
  output:
    argv.indexOf("--output") >= 0
      ? argv[argv.indexOf("--output") + 1]
      : undefined,
  uri: argv[argv.indexOf("--uri") + 1] || process.env.DATABASE_URI,
});

const main = async () => {
  const options = parseArgs(process.argv.slice(2));

  if (!options.dryRun) {
    throw new Error("TASK-01 is report-only; pass --dry-run.");
  }

  const source = options.sample
    ? sampleData
    : await readDatabase(options.uri);
  const report = buildDuplicateReport(source);
  const serialized = `${JSON.stringify(report, null, 2)}\n`;

  if (options.output) {
    await fs.writeFile(path.resolve(options.output), serialized, {
      encoding: "utf8",
      flag: "wx",
    });
  } else {
    process.stdout.write(serialized);
  }

  if (!options.sample) {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  main().catch(async (error) => {
    await mongoose.disconnect().catch(() => {});
    process.stderr.write(`TASK-01 dry-run failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  MIGRATION_ID,
  buildDuplicateReport,
  normalizeEmailValue,
  normalizePhoneValue,
  sampleData,
};
