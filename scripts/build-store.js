// Builds data/deadlock.rl from data/graph.json. Run: npm run build-store
const fs = require("node:fs");
const path = require("node:path");
const { Database } = require("@relate/relate");

const root = path.join(__dirname, "..");
const data = JSON.parse(fs.readFileSync(path.join(root, "data", "graph.json"), "utf8"));
const file = path.join(root, "data", "deadlock.rl");
for (const f of fs.readdirSync(path.join(root, "data"))) {
  if (f.startsWith("deadlock.rl")) fs.rmSync(path.join(root, "data", f));
}

const conn = Database.open(file).connect();
conn.begin();
conn.query("CREATE (:Meta {snapshot: $s})", { s: data.snapshot });
for (const [id, s] of Object.entries(data.sources)) {
  conn.query("CREATE (:Source {id:$id, title:$title, url:$url, note:$note})", { id, ...s });
}
for (const d of data.docs) conn.query("CREATE (:Doc {id:$id, name:$name})", d);
for (const e of data.edges) {
  conn.query(
    "MATCH (a:Doc {id:$from}), (b:Doc {id:$to}) CREATE (a)-[:ACCEPTED_FOR {source:$source, as:$as}]->(b)",
    e
  );
}
conn.commit();
const n = conn.query("MATCH (d:Doc) RETURN count(d) AS n").single().n;
const r = conn.query("MATCH ()-[r:ACCEPTED_FOR]->() RETURN count(r) AS n").single().n;
console.log(`store ${path.relative(root, file)}: ${n} documents, ${r} sourced edges`);
