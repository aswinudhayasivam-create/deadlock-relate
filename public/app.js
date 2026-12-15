const $ = (id) => document.getElementById(id);
let ov, pos = {}, current = null, stranded = new Set();
const EXAMPLES = [
  { label: "Only a utility bill, want PAN", held: ["utility_bill"], want: "pan" },
  { label: "Aadhaar + PAN, want passport", held: ["aadhaar", "pan"], want: "passport" },
  { label: "Only a ration card, lose it", held: ["ration_card"], want: "voter_id" },
  { label: "All five loop documents, no way in", held: ["aadhaar", "pan", "passport", "voter_id", "bank_account"], want: "birth_certificate" },
];
const hasIncoming = (id) => ov.edges.some((e) => e.to === id);
const name = (id) => ov.docs.find((d) => d.id === id).name;
const params = new URLSearchParams(location.search);
const saved = params.has("held") ? params.get("held").split(",").filter(Boolean) : JSON.parse(localStorage.getItem("deadlock-held") || "[]");
const drop = new Set((params.get("drop") || "").split(",").filter(Boolean));
let bpBase = null;

async function init() {
  ov = await DeadlockAPI.overview();
  layout();
  $("docs").innerHTML = ov.docs.map((d) =>
    `<label class="doc"><input type="checkbox" value="${d.id}" ${saved.includes(d.id) ? "checked" : ""}> ${d.name}</label>`).join("");
  $("want").innerHTML = ov.docs.map((d) => `<option value="${d.id}">${d.name}</option>`).join("");
  $("want").value = params.get("want") || "passport";
  $("docs").addEventListener("change", update);
  $("want").addEventListener("change", update);
  renderStatic();
  scheduleBreakpoint();
  $("examples").innerHTML = EXAMPLES.map((e, i) => `<button data-i="${i}">${e.label}</button>`).join("");
  $("examples").addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    const e = EXAMPLES[b.dataset.i];
    document.querySelectorAll("#docs input").forEach((i) => (i.checked = e.held.includes(i.value)));
    $("want").value = e.want; stranded = new Set(); update();
  });
  $("answer").addEventListener("click", (ev) => {
    const li = ev.target.closest("[data-lose]"); if (!li) return;
    const l = current.loss.find((x) => x.lost === li.dataset.lose);
    stranded = new Set(l.stranded); renderGraph(held());
  });
  update();
}

function layout() {
  const loopDocs = new Set(ov.loops.flat());
  const inner = ov.docs.filter((d) => loopDocs.has(d.id));
  const outer = ov.docs.filter((d) => !loopDocs.has(d.id));
  const place = (arr, r, off) => arr.forEach((d, i) => {
    const a = off + (i / arr.length) * Math.PI * 2;
    pos[d.id] = { x: 350 + r * Math.cos(a), y: 300 + r * Math.sin(a) };
  });
  place(inner, 130, -Math.PI / 2);
  place(outer, 245, -Math.PI / 2 + 0.2);
}

function held() { return [...document.querySelectorAll("#docs input:checked")].map((i) => i.value); }

// Graph labels drop the parenthetical, which does not fit inside a node.
const short = (s) => s.replace(/\s*\([^)]*\)\s*$/, "");

async function update() {
  const h = held();
  localStorage.setItem("deadlock-held", JSON.stringify(h));
  const want = $("want").value;
  current = await DeadlockAPI.analyze(h, want);
  renderAnswer(h, want);
  renderGraph(h);
  renderBreakpoint();
}

function renderAnswer(h, want) {
  stranded = new Set();
  const a = current, out = [];
  const loopDocs = new Set(ov.loops.flat());
  if (!h.length) {
    out.push(`<p>Tick the documents you hold. With none ticked, nothing can be reached: every document needs another one first.</p>`);
  } else if (h.includes(want)) {
    out.push(`<p class="path-line">You already hold ${name(want)}.</p>`);
  } else if (a.possible) {
    out.push(`<p class="path-line">${a.path.map(name).join(" → ")}</p>`);
    out.push(`<ul>${a.steps.map((st) => `<li>${name(st.from)} is accepted for ${name(st.to)} as <i>${st.as}</i> <span class="small">(source: ${ov.sources.find((x) => x.id === st.source).title.split(":")[0]})</span></li>`).join("")}</ul>`);
    out.push(`<p class="small">Shortest route from what you hold, each step an official accepted-document link. The model treats each link as "on the accepted list"; a real application often needs one document from each category (identity, address, date of birth).</p>`);
  } else if (!hasIncoming(want)) {
    out.push(`<p class="path-line">${name(want)} is not obtained from other documents in this graph.</p>`);
    out.push(`<p>It comes from its own issuing office, and Deadlock has no sourced rule for that, so it does not guess one.</p>`);
  } else {
    const entries = ov.hubs.filter((x) => !x.inLoop && x.opensWholeLoop);
    out.push(`<p class="path-line">No route to ${name(want)} from what you hold.</p>`);
    out.push(`<p>You are outside the loop and nothing you hold feeds into it. Get any one of these first:</p>`);
    out.push(entries.map((e) => `<span class="pill good">${e.name}</span>`).join(""));
  }
  if (h.length) {
    const lost = a.loss.map((l) => !hasIncoming(l.lost)
      ? `<li data-lose="${l.lost}" class="lose">${name(l.lost)}: not issued from other documents here, so you would go back to the issuing office.${l.stranded.length > 1 ? ` Until then, ${l.stranded.length - 1} documents below it are out of reach (${l.stranded.filter((x) => x !== l.lost).map(name).join(", ")}).` : ""}</li>`
      : l.recoverable
      ? `<li data-lose="${l.lost}" class="lose">${name(l.lost)}: can be got again from your other documents.</li>`
      : `<li data-lose="${l.lost}" class="lose">${name(l.lost)}: <b>cannot be got again</b> from the others${l.stranded.length > 1 ? `; ${l.stranded.length - 1} more would be out of reach (${l.stranded.filter((x) => x !== l.lost).map(name).join(", ")})` : ""}.</li>`).join("");
    out.push(`<h2 style="margin-top:14px">If you lose one</h2><div class="small">Click a line to mark the stranded documents red on the graph. This is about losing access to a paper, not about it being legally cancelled.</div><ul>${lost}</ul>`);
  }
  $("answer").innerHTML = out.join("");
}

function renderStatic() {
  const loopDocs = ov.hubs.filter((x) => x.inLoop).map((x) => x.name);
  const entries = ov.hubs.filter((x) => !x.inLoop && x.opensWholeLoop);
  const hubs = ov.hubs.filter((x) => x.inLoop).sort((a, b) => b.loops - a.loops);
  $("loops").innerHTML = `
    <p>${ov.loops.length} distinct loops (up to 5 documents long) run through ${loopDocs.length} documents: ${loopDocs.join(", ")}.
    Inside this group each document can be applied for with another one from the group, so none of them is a way in for someone holding none.</p>
    <p><b>Ways in:</b> ${entries.length} documents outside the group each unlock all of it:</p>
    <table><tr><th>Document</th><th>Applies directly to</th></tr>
    ${entries.map((e) => `<tr><td>${e.name}</td><td>${e.direct.map(name).join(", ")}</td></tr>`).join("")}</table>
    <p class="small">Loops each document sits in: ${hubs.map((x) => `${x.name} ${x.loops}`).join(", ")}.</p>`;
  $("queries").innerHTML = `<p class="small">These run in Relate, compiled to WebAssembly, inside a worker in your browser. Nothing is sent to a server. Parameters like $held are filled in from your ticks.</p>` +
    Object.entries(ov.queries).map(([k, v]) => `<div class="small"><b>${k}</b></div><pre>${v.replace(/</g, "&lt;")}</pre>`).join("");
  $("sources").innerHTML = `<p class="small">Snapshot of the official lists as of ${ov.snapshot}. Rules change, check the source before you rely on a link.</p><ul>` +
    ov.sources.map((s) => `<li><a href="${s.url}" target="_blank" rel="noopener">${s.title}</a>${s.note ? ` <span class="small">(${s.note})</span>` : ""}</li>`).join("") + "</ul>";
}

function renderGraph(h) {
  const pathIds = new Set(current.path || []);
  const pathEdges = new Set();
  (current.path || []).forEach((id, i, arr) => i && pathEdges.add(arr[i - 1] + ">" + id));
  const loopEdges = new Set();
  ov.loops.forEach((c) => c.forEach((id, i) => loopEdges.add(id + ">" + c[(i + 1) % c.length])));
  const loopDocs = new Set(ov.loops.flat());
  let svg = `<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#8b93a5"/></marker></defs>`;
  for (const e of ov.edges) {
    const a = pos[e.from], b = pos[e.to];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len * 7, ny = dx / len * 7; // offset so two-way links do not overlap
    const x1 = a.x + dx / len * 32 + nx, y1 = a.y + dy / len * 32 + ny;
    const x2 = b.x - dx / len * 35 + nx, y2 = b.y - dy / len * 35 + ny;
    const key = e.from + ">" + e.to;
    const cls = drop.has(key) ? "dropped" : pathEdges.has(key) ? "path" : loopEdges.has(key) ? "loop" : "";
    svg += `<line class="edge ${cls}" data-e="${key}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#ar)"><title>${name(e.from)} is accepted for ${name(e.to)}: ${e.as}</title></line>`;
  }
  for (const d of ov.docs) {
    const p = pos[d.id];
    const cls = [stranded.has(d.id) ? "stranded" : "", loopDocs.has(d.id) ? "inloop" : "", h.includes(d.id) ? "held" : "", pathIds.has(d.id) ? "path" : ""].join(" ");
    const words = short(d.name).split(" ");
    const mid = Math.ceil(words.length / 2);
    const l1 = words.slice(0, mid).join(" "), l2 = words.slice(mid).join(" ");
    svg += `<g class="node ${cls}"><circle cx="${p.x}" cy="${p.y}" r="30"/><text x="${p.x}" y="${p.y + (l2 ? -1 : 4)}">${l1}</text>${l2 ? `<text x="${p.x}" y="${p.y + 12}">${l2}</text>` : ""}</g>`;
  }
  $("graph").innerHTML = svg;
  $("graph").onclick = (ev) => {
    const ln = ev.target.closest("line"); if (!ln) return;
    const e = ov.edges.find((x) => x.from + ">" + x.to === ln.dataset.e);
    const src = ov.sources.find((x) => x.id === e.source);
    $("edge").innerHTML = `<b>${name(e.from)} → ${name(e.to)}</b>: ${e.as}.<br>Source: <a href="${src.url}" target="_blank" rel="noopener">${src.title}</a> <span class="small">(snapshot ${ov.snapshot})</span>`;
  };
}
// ---- What it would take: Breakpoint, the rule-impact analysis in public/breakpoint.js ----
function scheduleBreakpoint() {
  const run = () => computeBreakpoint();
  if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 2500 });
  else setTimeout(run, 80);
}

function computeBreakpoint() {
  try {
    const nodes = [...new Set(ov.loops.flat())];
    bpBase = {
      nodes,
      inner: ov.edges.filter((e) => nodes.includes(e.from) && nodes.includes(e.to)).map((e) => e.from + ">" + e.to),
      min: Breakpoint.minRuleChange(ov, ov.loops),
      kindest: Breakpoint.kindestFix(ov, ov.loops, 8),
      documents: Breakpoint.documents(ov),
    };
  } catch (err) {
    $("whatit").innerHTML = `<p class="small">The rule analysis could not run: ${String((err && err.message) || err)}</p>`;
    return;
  }
  renderBreakpoint();
  renderGraph(held());
}

function loopsLeft() {
  return Breakpoint.cycles(Breakpoint.edgesAfter(ov, drop), ov.docs.map((d) => d.id)).length;
}

function lossAfter() {
  const out = [];
  for (const start of Breakpoint.entries(ov)) {
    const before = Breakpoint.reach(ov.edges, [start]);
    const after = Breakpoint.reach(Breakpoint.edgesAfter(ov, drop), [start]);
    const gone = [...before].filter((x) => !after.has(x)).sort();
    if (gone.length) out.push({ start, gone });
  }
  return out;
}

function renderBreakpoint() {
  if (!bpBase) {
    $("whatit").innerHTML = '<p class="small">Counting every way these rules could change...</p>';
    return;
  }
  const m = bpBase.min, k = bpBase.kindest, d = bpBase.documents;
  const left = loopsLeft();
  const loss = lossAfter();
  const verdict = drop.size === 0
    ? `No rules dropped: all ${ov.loops.length} loops stand.`
    : left === 0
      ? `<b>Circle broken.</b> ${drop.size} links dropped${drop.size === m.size ? ", the fewest that works" : ""}.`
      : `<b>${left} of ${ov.loops.length} loops left</b> with ${drop.size} ${drop.size === 1 ? "link" : "links"} dropped.`;
  const route = Breakpoint.routeFragility(ov, held(), $("want").value);
  const steps = route.steps.map((s) => `<li>${name(s.from)} \u2192 ${name(s.to)}: ${s.alt ? `if this went, ${s.alt.map(name).join(" \u2192 ")}` : "<b>no other route</b>"}</li>`).join("");
  $("whatit").innerHTML = `
    <p class="num">${m.size} of the ${m.innerCount} links</p>
    <p>are the fewest rule changes that end every loop. No set of ${m.size - 1} works: all ${m.checked.toLocaleString()} smaller sets were tried, and every one leaves a loop standing.</p>
    <p class="num">${d.toEnter} document</p>
    <p>from outside is enough for a person to get in, and any of the ${d.waysIn} works. Holding all ${ov.docs.length} takes ${d.toHoldAll}, because the ways in are islands: nothing inside the graph issues them.</p>
    <p>A new document cannot break a loop, since adding a link never removes a cycle. Only a rule change does, and no rule change is free: the kindest ${k.size}-link fix still costs ${k.loss === 1 ? "one route" : `${k.loss} routes`}${k.who.length ? `, with ${k.who.map((w) => `${name(w.start)} losing ${w.gone.map(name).join(", ")}`).join("; ")}` : ""}.</p>
    <div class="bar">${verdict}</div>
    <table><tr><th></th><th>Rule inside the group</th><th>Loops</th></tr>
    ${bpBase.inner.map((key) => { const [a, b] = key.split(">"); const n = ov.loops.filter((c) => c.some((id, i) => id === a && c[(i + 1) % c.length] === b)).length; return `<tr class="${drop.has(key) ? "gone" : ""}"><td><input type="checkbox" data-drop="${key}" ${drop.has(key) ? "checked" : ""}></td><td>${name(a)} \u2192 ${name(b)}</td><td>${n}</td></tr>`; }).join("")}
    </table>
    <div class="bar"><button data-preset="min">Drop the fewest (${m.size})</button><button data-preset="kindest">Drop the kindest ${k.size}</button><button data-preset="none">Reset</button></div>
    <p class="small">${loss.length ? `Routes lost: ${loss.map((l) => `${name(l.start)} can no longer reach ${l.gone.map(name).join(", ")}`).join("; ")}.` : "No starting document loses a route."} These changes are hypothetical: the published lists are unchanged and nothing here is written back to the graph.</p>
    ${route.path && route.path.length > 1 ? `<h2 style="margin-top:14px">Your route holds on ${route.steps.length} ${route.steps.length === 1 ? "rule" : "rules"}</h2><ul>${steps}</ul><p class="small">Each step is one link in the published lists. If that link went, this is what would be left.</p>` : ""}`;
  $("whatit").onchange = (ev) => {
    const box = ev.target.closest("[data-drop]");
    if (!box) return;
    if (box.checked) drop.add(box.dataset.drop); else drop.delete(box.dataset.drop);
    renderBreakpoint();
    renderGraph(held());
  };
  $("whatit").onclick = (ev) => {
    const btn = ev.target.closest("[data-preset]");
    if (!btn) return;
    drop.clear();
    if (btn.dataset.preset === "min") m.drop.forEach((x) => drop.add(x));
    if (btn.dataset.preset === "kindest") k.drop.forEach((x) => drop.add(x));
    renderBreakpoint();
    renderGraph(held());
  };
}

init();
