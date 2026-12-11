// Prints a plain-text project brief whose numbers all come from the store.
const L = require("../lib");
const c = L.open();
const g = L.graph(c);
const cyc = L.loops(c);
const hubs = L.hubs(c, g.docs, cyc);
const nm = Object.fromEntries(g.docs.map((d) => [d.id, d.name]));
const group = [...new Set(cyc.flat())];
const ways = hubs.filter((h) => !h.inLoop);
console.log(`PROJECT: Deadlock, entry for the Relate by Neo4j hackathon (Devpost). Judging: 30 Relate and connected context, 25 functionality and completeness, 20 usefulness, 15 documentation and reproducibility, 10 creativity.

WHAT IT IS: Indian government paperwork as a graph. A node is a document. An edge X -> Y means X is on an official list of documents accepted when applying for Y. Every edge carries the official source and the reason (identity, address or date of birth proof). It answers: are there loops, which documents are a way in from outside the loops, what is the shortest route from what I hold to what I want, and if I lose one document can I get it back and what else is stranded.

FACTS FROM THE STORE (counted by running queries on the committed Relate store, snapshot ${g.snapshot}):
- ${g.docs.length} documents, ${g.edges.length} edges, ${g.sources.length} official sources.
- ${cyc.length} distinct loops of 2 to 5 documents, all inside this group of ${group.length}: ${group.map((x) => nm[x]).join(", ")}.
- ${ways.length} documents outside that group each lead into it: ${ways.map((w) => `${w.name} (applies directly to ${w.direct.map((x) => nm[x]).join(", ")})`).join("; ")}.
- Within the group, no document is a way in for someone who holds none of them.
- No sourced rule exists in the graph for how the ${ways.length} way-in documents are issued, so they are leaves with no incoming edge.

HOW RELATE IS USED: embedded single-file store (Node package @relate/relate), committed in the repo. Cypher queries: variable-length cycle match for loops, variable-length reachability from the held set, shortestPath for routes, and reachability with one held document removed for the loss test. A small Node server and one static page sit on top. Everything runs offline.

THE EDGES (from -> to : reason : source id):
${g.edges.map((e) => `${nm[e.from]} -> ${nm[e.to]} : ${e.as} : ${e.source}`).join("\n")}

SOURCES:
${g.sources.map((s) => `${s.id}: ${s.title} ${s.url}`).join("\n")}

KNOWN LIMITS: a link means "on the accepted list"; real applications usually need one document from each category (identity, address, date of birth). Only five application types are modelled (Aadhaar, PAN, passport, voter ID, bank account). Rules change, the snapshot date is stored in the store. The code was written with AI assistance, disclosed in the README.

PLEASE REVIEW AS A HACKATHON JUDGE: (1) Is the idea clear and useful? (2) Is the use of a graph database meaningful, or could a plain list do it? (3) What would raise the score most in the remaining time (about one day, free tools only)? (4) Anything in the facts above that looks wrong, misleading or overclaimed? Base your answer only on the facts above, say what you cannot judge from them, and keep it under 350 words.`);
