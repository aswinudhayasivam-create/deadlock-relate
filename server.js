// Tiny HTTP server: serves public/ and answers /api/* from the Relate store. No dependencies.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const L = require("./lib");

const conn = L.open();
const g = L.graph(conn);
const cycles = L.loops(conn);
const hubs = L.hubs(conn, g.docs, cycles);
const overview = { ...g, loops: cycles, hubs, queries: L.QUERIES };

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/overview") return send(res, 200, overview);
  if (url.pathname === "/api/analyze") {
    const held = (url.searchParams.get("held") || "").split(",").filter(Boolean);
    const want = url.searchParams.get("want") || "";
    return send(res, 200, L.analyze(conn, held, want));
  }
  const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const file = path.join(__dirname, "public", path.normalize(rel).replace(/^(\.\.[/\\])+/, ""));
  if (!file.startsWith(path.join(__dirname, "public")) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
    return send(res, 404, "not found", "text/plain");
  send(res, 200, fs.readFileSync(file), types[path.extname(file)] || "application/octet-stream");
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Deadlock on http://localhost:${port}`));
