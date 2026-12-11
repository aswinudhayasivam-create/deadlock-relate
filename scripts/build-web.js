// Copies what the static (browser) build needs: the Relate WASM engine and the graph data.
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const pkg = path.join(root, "node_modules", "@relate", "relate-wasm");
const out = path.join(root, "public", "relate");
fs.mkdirSync(out, { recursive: true });
for (const f of ["relate.js", "relate_bg.wasm", "trap.js"]) fs.copyFileSync(path.join(pkg, f), path.join(out, f));
fs.cpSync(path.join(pkg, "snippets"), path.join(out, "snippets"), { recursive: true });
fs.copyFileSync(path.join(root, "data", "graph.json"), path.join(root, "public", "graph.json"));
console.log("web build files copied to public/");
