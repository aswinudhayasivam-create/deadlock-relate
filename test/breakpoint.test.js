const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lib");
const B = require("../public/breakpoint.js");

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "graph.json"), "utf8"));
const conn = L.open();
const g = L.graph(conn);
const cyc = L.loops(conn);
const ids = g.docs.map((d) => d.id);

test("the edge-list cycle search agrees with the Cypher loop match", () => {
  const js = B.cycles(g.edges, ids);
  assert.strictEqual(js.length, 42);
  assert.deepStrictEqual(js, cyc);
});

test("every loop counted once per link adds up to the total length of the loops", () => {
  const imp = B.impact(g, cyc);
  assert.strictEqual(imp.length, 34);
  assert.strictEqual(imp.reduce((a, x) => a + x.loops, 0), cyc.reduce((a, c) => a + c.length, 0));
  assert.strictEqual(cyc.reduce((a, c) => a + c.length, 0), 148);
  // The eight links from outside the group sit in no loop at all.
  assert.strictEqual(imp.filter((x) => x.loops === 0).length, 34 - 17);
});

test("one link is the only door, and dropping it strands five documents", () => {
  const imp = B.impact(g, cyc);
  const doors = imp.filter((x) => x.onlyDoor);
  assert.strictEqual(doors.length, 1);
  assert.strictEqual(doors[0].key, "land_records>voter_id");
  assert.deepStrictEqual(doors[0].lost, [
    { start: "land_records", gone: ["aadhaar", "bank_account", "pan", "passport", "voter_id"] },
  ]);
});

test("eight links are the fewest rule changes that end every loop, and no smaller set works", () => {
  const m = B.minRuleChange(g, cyc);
  assert.strictEqual(m.size, 8);
  assert.strictEqual(m.innerCount, 17);
  assert.ok(m.checked > 0, "the smaller sets were actually tried");
  assert.strictEqual(m.smallerWorks, 0, "no set of seven or fewer breaks the circle");
  assert.strictEqual(B.cycles(B.edgesAfter(g, m.drop), ids).length, 0);
  // The set only touches links inside the group, and it matches a topological order of the group.
  assert.strictEqual(m.order.length, 5);
  const pos = new Map(m.order.map((d, i) => [d, i]));
  for (const key of m.drop) {
    const [a, b] = key.split(">");
    assert.ok(pos.get(a) > pos.get(b), `${key} runs with the order`);
  }
});

test("no rule change is free: every fix that ends the loops cuts a route", () => {
  const k = B.kindestFix(g, cyc, 8);
  assert.strictEqual(k.size, 8);
  assert.ok(k.acyclicSets > 0, "acyclic sets were found and measured");
  assert.strictEqual(k.loss, 2);
  assert.deepStrictEqual(k.who.map((w) => [w.start, w.gone]), [
    ["nrega_card", ["voter_id"]],
    ["ration_card", ["voter_id"]],
  ]);
  assert.ok(k.loss >= 1, "there is no fix that costs nothing");
  assert.strictEqual(B.cycles(B.edgesAfter(g, k.drop), ids).length, 0);
});

test("a new document can never break a loop, whatever is added", () => {
  const existing = new Set(g.edges.map((e) => e.from + ">" + e.to));
  for (const a of ids) {
    for (const b of ids) {
      if (a === b || existing.has(a + ">" + b)) continue;
      const added = B.cycles(g.edges.concat([{ from: a, to: b, source: "x", as: "x" }]), ids);
      const has = new Set(added.map((c) => c.join(">")));
      for (const c of cyc) assert.ok(has.has(c.join(">")), `adding ${a}>${b} lost loop ${c.join(">")}`);
    }
  }
});

test("one way-in document is enough to enter; eight documents hold everything", () => {
  const d = B.documents(g);
  assert.strictEqual(d.waysIn, 8);
  assert.strictEqual(d.toEnter, 1);
  assert.strictEqual(d.anyOf.length, 8);
  assert.strictEqual(d.toHoldAll, 8);
  assert.strictEqual(d.cover.length, 8);
});

test("the shortest route here is the same length Relate returns, and every step is a real link", () => {
  const cases = [
    ["utility_bill", "pan"],
    ["pan", "passport"],
    ["pan", "utility_bill"],
    ["aadhaar", "pan"],
    ["ration_card", "bank_account"],
  ];
  for (const [from, to] of cases) {
    const js = B.shortest(g.edges, [from], to);
    const relate = L.shortestPath(conn, [from], to);
    if (!relate) {
      assert.strictEqual(js, null, `${from} to ${to} has no route in either`);
      continue;
    }
    assert.strictEqual(js.length, relate.length, `${from} to ${to} is the same length`);
    assert.strictEqual(js[0], from);
    assert.strictEqual(js[js.length - 1], to);
    for (let i = 1; i < js.length; i++) {
      assert.ok(g.edges.some((e) => e.from === js[i - 1] && e.to === js[i]), `step ${js[i - 1]}>${js[i]} exists`);
    }
  }
});

test("a route is only as strong as its weakest rule", () => {
  const a = B.routeFragility(g, ["utility_bill"], "pan");
  assert.deepStrictEqual(a.path, ["utility_bill", "passport", "pan"]);
  assert.deepStrictEqual(a.steps[0].alt, ["utility_bill", "voter_id", "pan"]);
  const b = B.routeFragility(g, ["land_records"], "pan");
  assert.deepStrictEqual(b.path, ["land_records", "voter_id", "pan"]);
  assert.strictEqual(b.steps[0].alt, null);
  const c = B.routeFragility(g, ["pan"], "pan");
  assert.deepStrictEqual(c.steps, []);
});
