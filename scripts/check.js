const L = require("../lib");
const c = L.open();
const g = L.graph(c);
console.log(g.docs.length, "docs", g.edges.length, "edges");
const cyc = L.loops(c);
console.log(cyc.length, "loops"); console.log(cyc.slice(0,5).map(x=>x.join(">")));
const h = L.hubs(c, g.docs, cyc);
console.log(h.sort((a,b)=>b.loops-a.loops).map(x=>[x.id,x.loops,x.unlocks,x.opensWholeLoop].join(" ")).join("\n"));
console.log(JSON.stringify(L.analyze(c, ["pan"], "passport")));
