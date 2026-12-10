// Baseline (T48): create every collection and build the indexes declared in
// the Mongoose schemas. syncIndexes() is idempotent: it creates missing
// indexes and drops ones no longer declared, so rerunning it is safe.
// Creating collections up front also avoids "catalog changes" errors when the
// first write to a collection happens inside a transaction.
const fs = require("node:fs");
const path = require("node:path");

const MODELS_DIR = path.join(__dirname, "..", "models");

const up = async ({ mongoose }) => {
  for (const file of fs.readdirSync(MODELS_DIR).filter((name) => name.endsWith(".js")).sort()) {
    require(path.join(MODELS_DIR, file));
  }
  for (const name of mongoose.modelNames().sort()) {
    const model = mongoose.model(name);
    await model.createCollection().catch((error) => {
      // 48 = NamespaceExists
      if (error.code !== 48) throw error;
    });
    await model.syncIndexes();
  }
};

module.exports = { up };
