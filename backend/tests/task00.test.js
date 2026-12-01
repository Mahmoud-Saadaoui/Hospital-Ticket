const mongoose = require("mongoose");

const TestRecord =
  mongoose.models.Task00TestRecord ||
  mongoose.model(
    "Task00TestRecord",
    new mongoose.Schema({ value: { type: String, required: true } })
  );

describe("TASK-00 backend transaction harness", () => {
  beforeAll(async () => {
    await TestRecord.createCollection();
  });

  it("commits a transaction on the in-memory replica set", async () => {
    const session = await mongoose.startSession();

    try {
      session.startTransaction();
      await TestRecord.create([{ value: "committed" }], { session });
      await session.commitTransaction();
    } finally {
      await session.endSession();
    }

    await expect(TestRecord.countDocuments({ value: "committed" })).resolves.toBe(
      1
    );
  });

  it("aborts a transaction without persisting its write", async () => {
    const session = await mongoose.startSession();

    try {
      session.startTransaction();
      await TestRecord.create([{ value: "aborted" }], { session });
      await session.abortTransaction();
    } finally {
      await session.endSession();
    }

    await expect(TestRecord.countDocuments({ value: "aborted" })).resolves.toBe(
      0
    );
  });
});
