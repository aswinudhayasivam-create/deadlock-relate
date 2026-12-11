const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib");

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "graph.json"), "utf8"));
const conn = L.open();
const g = L.graph(conn);

test("every edge has a known source with an official https URL", () => {
  const ids = new Set(data.docs.map((d) => d.id));
  const seen = new Set();
  for (const e of data.edges) {
    assert.ok(ids.has(e.from) && ids.has(e.to), `unknown document in ${e.from}>${e.to}`);
    assert.ok(data.sources[e.source], `no source ${e.source}`);
    assert.ok(e.as, `no reason on ${e.from}>${e.to}`);
    assert.notStrictEqual(e.from, e.to);
    assert.ok(!seen.has(e.from + e.to), `duplicate ${e.from}>${e.to}`);
    seen.add(e.from + e.to);
  }
  for (const s of Object.values(data.sources)) {
    assert.match(s.url, /^https:\/\/([a-z0-9.-]+\.)?(gov\.in|rbi\.org\.in)\//);
  }
});

test("committed store matches data/graph.json", () => {
  assert.strictEqual(g.docs.length, data.docs.length);
  assert.strictEqual(g.edges.length, data.edges.length);
  assert.strictEqual(g.snapshot, data.snapshot);
});

test("loop group is Aadhaar, PAN, passport, voter ID, bank account", () => {
  const loops = L.loops(conn);
  assert.ok(loops.length > 0);
  assert.deepStrictEqual([...new Set(loops.flat())].sort(), ["aadhaar", "bank_account", "pan", "passport", "voter_id"]);
  for (const c of loops) {
    for (let i = 0; i < c.length; i++) {
      const a = c[i], b = c[(i + 1) % c.length];
      assert.ok(g.edges.some((e) => e.from === a && e.to === b), `loop uses missing edge ${a}>${b}`);
    }
  }
});

test("holding nothing reaches nothing; a way-in document reaches the whole loop group", () => {
  assert.deepStrictEqual(L.analyze(conn, [], "passport").reachable, []);
  const r = L.analyze(conn, ["utility_bill"], "pan");
  assert.deepStrictEqual(r.path, ["utility_bill", "passport", "pan"]);
  assert.ok(["aadhaar", "bank_account", "pan", "passport", "voter_id"].every((x) => r.reachable.includes(x)));
});

test("shortest path is the shortest", () => {
  assert.deepStrictEqual(L.shortestPath(conn, ["pan"], "passport"), ["pan", "voter_id", "passport"]);
  assert.strictEqual(L.shortestPath(conn, ["aadhaar"], "pan").length, 2);
  assert.strictEqual(L.shortestPath(conn, ["utility_bill"], "utility_bill").length, 1);
  assert.strictEqual(L.shortestPath(conn, ["pan"], "utility_bill"), null);
});

test("losing a loop document with no way-in is not recoverable, with a way-in it is", () => {
  const a = L.analyze(conn, ["aadhaar"], "pan");
  assert.strictEqual(a.loss[0].recoverable, false);
  const b = L.analyze(conn, ["aadhaar", "birth_certificate"], "pan");
  assert.strictEqual(b.loss.find((l) => l.lost === "aadhaar").recoverable, true);
});

test("documents outside the loop group are not reachable from inside it", () => {
  const r = L.reachable(conn, ["aadhaar"]);
  assert.ok(!r.includes("birth_certificate") && !r.includes("driving_licence"));
});

test("headline numbers used in the README", () => {
  assert.strictEqual(g.docs.length, 13);
  assert.strictEqual(g.edges.length, 34);
  assert.strictEqual(L.loops(conn).length, 42);
  const byLen = {};
  for (const c of L.loops(conn)) byLen[c.length] = (byLen[c.length] || 0) + 1;
  assert.deepStrictEqual(byLen, { 2: 8, 3: 12, 4: 14, 5: 8 });
});

test("route steps carry the sourced reason", () => {
  const r = L.analyze(conn, ["utility_bill"], "pan");
  assert.strictEqual(r.steps.length, 2);
  assert.ok(r.steps.every((st) => st.as && st.source));
});
