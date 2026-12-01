const {
  buildIndexPlan,
  parseMongoVersion,
  selectIndexStrategy,
} = require("../migrations/task09-index-strategy");

describe("TASK-09 MongoDB index strategy", () => {
  it("parses a MongoDB server version", () => {
    expect(parseMongoVersion("7.0.45")).toEqual({
      major: 7,
      minor: 0,
      patch: 45,
      raw: "7.0.45",
    });
  });

  it("uses equality partial filters for supported MongoDB versions", () => {
    const strategy = selectIndexStrategy("5.0.20");
    const plan = buildIndexPlan(strategy);

    expect(strategy.supported).toBe(true);
    expect(strategy.strategy).toBe("equality-partial-occupiesSlot");
    expect(plan.applyNow).toBe(false);
    expect(plan.indexes).toHaveLength(2);
    expect(plan.indexes[0].partialFilterExpression).toEqual({
      occupiesSlot: true,
    });
    expect(plan.indexes[1].partialFilterExpression).toEqual({
      occupiesSlot: true,
    });
  });

  it("stops partial-index planning for unsupported versions", () => {
    const strategy = selectIndexStrategy("3.0.15");

    expect(strategy.supported).toBe(false);
    expect(strategy.strategy).toBe(
      "transactional-guard-no-partial-index"
    );
    expect(buildIndexPlan(strategy).indexes).toEqual([]);
  });
});
