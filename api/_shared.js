// Shared setup for the serverless endpoints. Same code as server.js, run per request.
const L = require("../lib");
let cache;
function state() {
  if (!cache) {
    const conn = L.open();
    const g = L.graph(conn);
    const cycles = L.loops(conn);
    cache = { conn, overview: { ...g, loops: cycles, hubs: L.hubs(conn, g.docs, cycles), queries: L.QUERIES } };
  }
  return cache;
}
module.exports = { state, analyze: (held, want) => L.analyze(state().conn, held, want) };
