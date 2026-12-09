const fs = require("node:fs");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

let replicaSet;

beforeAll(async () => {
  const systemBinary =
    process.env.MONGOMS_SYSTEM_BINARY ||
    (fs.existsSync("/usr/bin/mongod") ? "/usr/bin/mongod" : undefined);

  replicaSet = await MongoMemoryReplSet.create({
    ...(systemBinary ? { binary: { systemBinary } } : {}),
    replSet: { count: 1 },
    // Parallel test files each start a mongod; the 5 ms default makes
    // transactions fail with LockTimeout under CPU load.
    instanceOpts: [
      { args: ["--setParameter", "maxTransactionLockRequestTimeoutMillis=5000"] },
    ],
  });

  await mongoose.connect(replicaSet.getUri(), {
    dbName: "task00-test",
  });

  // Create collections and indexes before any test opens a transaction,
  // otherwise writes can fail with "catalog changes; please retry".
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

afterEach(async () => {
  const collections = Object.values(mongoose.connection.collections);

  await Promise.all(
    collections.map((collection) => collection.deleteMany({}))
  );
  // Raw collection deletes skip model hooks, so drop the cached ClinicConfig (T24).
  require("../services/clinicConfigService").invalidateClinicConfigCache();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replicaSet) {
    await replicaSet.stop();
  }
});
