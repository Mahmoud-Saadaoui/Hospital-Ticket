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
  });

  await mongoose.connect(replicaSet.getUri(), {
    dbName: "task00-test",
  });
});

afterEach(async () => {
  const collections = Object.values(mongoose.connection.collections);

  await Promise.all(
    collections.map((collection) => collection.deleteMany({}))
  );
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replicaSet) {
    await replicaSet.stop();
  }
});
