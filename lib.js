// Node side: opens the committed Relate store (data/deadlock.rl) and re-exports the shared core.
const fs = require("node:fs");
const path = require("node:path");
const { Database } = require("@relate/relate");
const core = require("./public/core.js");

const STORE = path.join(__dirname, "data", "deadlock.rl");

function open(file = STORE) {
  // On read-only hosts (serverless) copy the committed store to a temp dir first.
  try {
    fs.accessSync(path.dirname(file), fs.constants.W_OK);
  } catch {
    const tmp = path.join(require("node:os").tmpdir(), "deadlock.rl");
    if (!fs.existsSync(tmp)) fs.copyFileSync(file, tmp);
    file = tmp;
  }
  return Database.open(file).connect();
}


module.exports = { ...core, open, STORE };
