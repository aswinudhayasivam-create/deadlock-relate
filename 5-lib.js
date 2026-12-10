// Deadlock analysis. Every question is a Cypher query run by the embedded Relate engine.
const fs = require("node:fs");
const path = require("node:path");
const { Database } = require("@relate/relate");

const STORE = path.join(__dirname, "data", "deadlock.rl");
const MAXHOP = 8;

// The Cypher the app runs, shown in the UI so the Relate work is visible.
const QUERIES = {
  loops: "MATCH p = (x:Doc)-[:ACCEPTED_FOR*2..5]->(x) RETURN [n IN nodes(p) | n.id] AS ids",
  reachable: "MATCH (h:Doc)-[:ACCEPTED_FOR*1..8]->(y:Doc) WHERE h.id IN $held RETURN DISTINCT y.id AS id",
  route: "MATCH p = shortestPath((a:Doc {id:$a})-[:ACCEPTED_FOR*1..8]->(b:Doc {id:$b})) RETURN [n IN nodes(p) | n.id] AS ids",
  step: "MATCH (a:Doc {id:$a})-[r:ACCEPTED_FOR]->(b:Doc {id:$b}) RETURN r.as AS as, r.source AS source",
};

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

function q(conn, text, params) {
  return conn.query(text, params || {}).rows;
}

function graph(conn) {
  const docs = q(conn, "MATCH (d:Doc) RETURN d.id AS id, d.name AS name ORDER BY d.name");
  const edges = q(conn,
    "MATCH (a:Doc)-[r:ACCEPTED_FOR]->(b:Doc) RETURN a.id AS from, b.id AS to, r.source AS source, r.as AS as ORDER BY a.id, b.id");
  const sources = q(conn, "MATCH (s:Source) RETURN s.id AS id, s.title AS title, s.url AS url, s.note AS note");
  const meta = q(conn, "MATCH (m:Meta) RETURN m.snapshot AS snapshot")[0] || {};
  return { docs, edges, sources, snapshot: meta.snapshot };
}

// Simple cycles of length 2..maxLen, each reported once.
function loops(conn, maxLen = 5) {
  const rows = q(conn,
    `MATCH p = (x:Doc)-[:ACCEPTED_FOR*2..${maxLen}]->(x) RETURN [n IN nodes(p) | n.id] AS ids`);
  const seen = new Map();
  for (const { ids } of rows) {
    const ring = ids.slice(0, -1);
    if (new Set(ring).size !== ring.length) continue;
    const min = ring.reduce((m, v, i) => (v < ring[m] ? i : m), 0);
    const canon = ring.slice(min).concat(ring.slice(0, min));
    seen.set(canon.join(">"), canon);
  }
  return [...seen.values()].sort((a, b) => a.length - b.length || a.join().localeCompare(b.join()));
}

// Everything you can get, directly or through other documents, starting from `held`.
function reachable(conn, held) {
  if (!held.length) return [];
  const rows = q(conn,
    `MATCH (h:Doc)-[:ACCEPTED_FOR*1..${MAXHOP}]->(y:Doc) WHERE h.id IN $held RETURN DISTINCT y.id AS id`,
    { held });
  return [...new Set([...held, ...rows.map((r) => r.id)])];
}

function shortestPath(conn, held, want) {
  if (held.includes(want)) return [want];
  let best = null;
  for (const h of held) {
    const rows = q(conn,
      `MATCH p = shortestPath((a:Doc {id:$a})-[:ACCEPTED_FOR*1..${MAXHOP}]->(b:Doc {id:$b})) RETURN [n IN nodes(p) | n.id] AS ids`,
      { a: h, b: want });
    if (rows.length && (!best || rows[0].ids.length < best.length)) best = rows[0].ids;
  }
  return best;
}

// Per document: how many loops it sits in, and which documents it unlocks.
function hubs(conn, docs, cycles) {
  const inLoops = Object.fromEntries(docs.map((d) => [d.id, 0]));
  for (const c of cycles) for (const id of c) inLoops[id]++;
  const loopDocs = new Set(cycles.flat());
  const out = docs.map((d) => {
    const reach = reachable(conn, [d.id]);
    const direct = q(conn, "MATCH (:Doc {id:$id})-[:ACCEPTED_FOR]->(y:Doc) RETURN y.id AS id", { id: d.id }).map((r) => r.id);
    return {
      direct,
      id: d.id,
      name: d.name,
      loops: inLoops[d.id],
      inLoop: loopDocs.has(d.id),
      unlocks: reach.length - 1,
      opensWholeLoop: [...loopDocs].every((x) => reach.includes(x)),
    };
  });
  return out;
}

function analyze(conn, held, want) {
  const g = graph(conn);
  const ids = new Set(g.docs.map((d) => d.id));
  held = [...new Set(held)].filter((x) => ids.has(x));
  const have = reachable(conn, held);
  const result = { held, reachableCount: have.length, reachable: have };
  if (want && ids.has(want)) {
    const p = shortestPath(conn, held, want);
    result.want = want;
    result.path = p;
    result.possible = !!p;
    result.steps = p ? p.slice(1).map((to, i) => {
      const r = q(conn, QUERIES.step, { a: p[i], b: to })[0];
      return { from: p[i], to, as: r.as, source: r.source };
    }) : [];
  }
  // Which documents have no route from what you hold?
  result.stuck = g.docs.map((d) => d.id).filter((id) => !have.includes(id));
  // Loss test: for each held document, can it be got back, and what else is stranded?
  result.loss = held.map((lost) => {
    const rest = held.filter((x) => x !== lost);
    const after = reachable(conn, rest);
    const stranded = have.filter((x) => !after.includes(x));
    return { lost, recoverable: after.includes(lost), stranded };
  });
  return result;
}

module.exports = { QUERIES, open, graph, loops, reachable, shortestPath, hubs, analyze, STORE };
