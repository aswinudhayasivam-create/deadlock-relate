// Browser store: the Relate WASM engine lives in this worker, an in-memory graph built from graph.json.
// The analysis code is public/core.js, the same file the Node build uses.
const abs = (p) => new URL(p, self.location.origin).href;

const ready = (async () => {
  const relate = await import(/* @vite-ignore */ abs("/relate/relate.js"));
  await relate.default();
  const db = new relate.RelateDb();
  const run = (text, params) => {
    const env = JSON.parse(db.execute(text, params ? JSON.stringify(params) : null));
    if (env.error) throw new Error(env.error);
    return env;
  };
  const data = await (await fetch(abs("/graph.json"))).json();
  run("CREATE (:Meta {snapshot: $s})", { s: data.snapshot });
  for (const [id, s] of Object.entries(data.sources)) {
    run("CREATE (:Source {id:$id, title:$title, url:$url, note:$note})", { id, ...s });
  }
  for (const d of data.docs) run("CREATE (:Doc {id:$id, name:$name})", d);
  for (const e of data.edges) {
    run("MATCH (a:Doc {id:$from}), (b:Doc {id:$to}) CREATE (a)-[:ACCEPTED_FOR {source:$source, as:$as}]->(b)", e);
  }
  const code = await (await fetch(abs("/core.js"))).text();
  const mod = { exports: {} };
  new Function("module", "exports", code)(mod, mod.exports);
  const conn = { query: (text, params) => ({ rows: run(text, params).rows }) };
  return { core: mod.exports, conn };
})();

self.onmessage = async (event) => {
  const { id, fn, args } = event.data;
  try {
    const { core, conn } = await ready;
    const result = fn === "overview" ? core.overview(conn) : core.analyze(conn, args[0], args[1]);
    self.postMessage({ id, result });
  } catch (e) {
    self.postMessage({ id, error: String(e && e.message || e) });
  }
};
