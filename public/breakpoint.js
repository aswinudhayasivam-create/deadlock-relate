// Breakpoint: what each official link is holding up, and what it would take to end the circle.
//
// The inputs are the same Relate answers the rest of the app uses: graph(conn) (documents and
// edges, straight out of Cypher) and loops(conn) (the cycles, from one Cypher match). Everything
// here works on that edge list, so a rule can be taken away and the same questions asked again.
//
// Two claims this file is built to support, and the test file checks both:
//   1. No document added anywhere ends a loop. A cycle survives any new edge, so the circle can
//      only be broken by removing rules, never by adding papers.
//   2. The fewest rules that have to go is found exactly: every acyclic subgraph has a topological
//      order, so trying all orders of the five documents finds the smallest set of links to drop.
//      The answer is then re-checked the slow way, by trying every smaller set.
(function (root) {
const MAXLEN = 5; // on five documents no simple cycle can be longer than five

const key = (e) => e.from + ">" + e.to;

function edgesAfter(g, drop) {
  const d = drop instanceof Set ? drop : new Set(drop || []);
  return g.edges.filter((e) => !d.has(key(e)));
}

function adjacency(edges) {
  const adj = new Map();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from).push(e.to);
  }
  return adj;
}

// Everything reachable from `starts`, following the links as they are.
function reach(edges, starts) {
  const adj = adjacency(edges);
  const seen = new Set(starts);
  const stack = [...starts];
  while (stack.length) {
    const x = stack.pop();
    for (const y of adj.get(x) || []) if (!seen.has(y)) { seen.add(y); stack.push(y); }
  }
  return seen;
}

// All simple cycles of 2..MAXLEN documents, each reported once, in the same canonical form core.js uses.
function cycles(edges, docs) {
  const adj = adjacency(edges);
  const out = new Map();
  const walk = (start, path) => {
    const last = path[path.length - 1];
    for (const y of adj.get(last) || []) {
      if (y === start && path.length >= 2) {
        const ring = path.slice();
        const min = ring.reduce((m, v, i) => (v < ring[m] ? i : m), 0);
        const canon = ring.slice(min).concat(ring.slice(0, min));
        out.set(canon.join(">"), canon);
      } else if (!path.includes(y) && path.length < MAXLEN) {
        walk(start, path.concat([y]));
      }
    }
  };
  for (const d of docs) walk(d, [d]);
  return [...out.values()].sort((a, b) => a.length - b.length || a.join().localeCompare(b.join()));
}

// Documents nothing else in the graph is accepted for: the ways in, and the leaves.
function entries(g) {
  const to = new Set(g.edges.map((e) => e.to));
  return g.docs.map((d) => d.id).filter((id) => !to.has(id)).sort();
}

function isAcyclic(edges, nodes) {
  const set = new Set(nodes);
  const indeg = new Map(nodes.map((n) => [n, 0]));
  const adj = new Map(nodes.map((n) => [n, []]));
  for (const e of edges) {
    if (!set.has(e.from) || !set.has(e.to)) continue;
    adj.get(e.from).push(e.to);
    indeg.set(e.to, indeg.get(e.to) + 1);
  }
  const queue = nodes.filter((n) => indeg.get(n) === 0);
  let seen = 0;
  while (queue.length) {
    const n = queue.pop();
    seen++;
    for (const m of adj.get(n)) {
      indeg.set(m, indeg.get(m) - 1);
      if (indeg.get(m) === 0) queue.push(m);
    }
  }
  return seen === nodes.length;
}

function permutations(arr) {
  if (arr.length <= 1) return [arr];
  const out = [];
  arr.forEach((v, i) => {
    for (const rest of permutations(arr.slice(0, i).concat(arr.slice(i + 1)))) out.push([v, ...rest]);
  });
  return out;
}

function combinations(arr, k) {
  if (k === 0) return [[]];
  if (k > arr.length) return [];
  const out = [];
  for (let i = 0; i <= arr.length - k; i++) {
    for (const rest of combinations(arr.slice(i + 1), k - 1)) out.push([arr[i], ...rest]);
  }
  return out;
}

// For each link: how many of the loops it sits in, and who loses a route if the rule went.
function impact(g, cyc) {
  const ents = entries(g);
  const base = new Map(ents.map((e) => [e, reach(g.edges, [e])]));
  return g.edges.map((e) => {
    const k = key(e);
    const rest = g.edges.filter((x) => key(x) !== k);
    const lost = [];
    for (const start of ents) {
      const after = reach(rest, [start]);
      const gone = [...base.get(start)].filter((x) => !after.has(x)).sort();
      if (gone.length) lost.push({ start, gone });
    }
    const loops = cyc.filter((c) => c.some((id, i) => id === e.from && c[(i + 1) % c.length] === e.to)).length;
    return { key: k, from: e.from, to: e.to, loops, lost, onlyDoor: lost.length > 0 };
  });
}

// The fewest links inside the loop group that have to go before no loop is left.
// Exact: every acyclic subgraph has a topological order, so the minimum over all orders is the answer.
// Then re-checked by trying every smaller set of links, which is what makes the "no set of seven" claim a proof.
function minRuleChange(g, cyc) {
  const nodes = [...new Set(cyc.flat())].sort();
  const inner = g.edges.filter((e) => nodes.includes(e.from) && nodes.includes(e.to)).map(key);
  let best = null;
  for (const order of permutations(nodes)) {
    const pos = new Map(order.map((d, i) => [d, i]));
    const drop = inner.filter((k) => {
      const [a, b] = k.split(">");
      return pos.get(a) > pos.get(b);
    });
    if (!best || drop.length < best.drop.length) best = { order, drop };
  }
  let smallerWorks = 0;
  let checked = 0;
  for (let k = 0; k < best.drop.length; k++) {
    for (const combo of combinations(inner, k)) {
      checked++;
      if (isAcyclic(edgesAfter(g, combo), nodes)) smallerWorks++;
    }
  }
  return {
    size: best.drop.length,
    drop: best.drop.slice().sort(),
    order: best.order,
    innerCount: inner.length,
    checked,
    smallerWorks,
  };
}

// Of the fixes that do end every loop, the one that cuts the fewest routes. Every acyclic set of
// links is tried, so this is the true minimum, not the best of a sample.
function kindestFix(g, cyc, minSize) {
  const nodes = [...new Set(cyc.flat())].sort();
  const inner = g.edges.filter((e) => nodes.includes(e.from) && nodes.includes(e.to)).map(key);
  const ents = entries(g);
  const base = new Map(ents.map((e) => [e, reach(g.edges, [e])]));
  let best = null;
  let acyclicSets = 0;
  let checked = 0;
  const n = inner.length;
  for (let mask = 0; mask < 1 << n; mask++) {
    let bits = 0;
    for (let i = 0; i < n; i++) if ((mask >> i) & 1) bits++;
    if (bits < minSize) continue;
    checked++;
    const drop = [];
    for (let i = 0; i < n; i++) if ((mask >> i) & 1) drop.push(inner[i]);
    const edges = edgesAfter(g, drop);
    if (!isAcyclic(edges, nodes)) continue;
    acyclicSets++;
    let loss = 0;
    const who = [];
    for (const start of ents) {
      const after = reach(edges, [start]);
      const gone = [...base.get(start)].filter((x) => !after.has(x)).sort();
      if (gone.length) {
        loss += gone.length;
        who.push({ start, gone });
      }
    }
    if (!best || loss < best.loss) best = { loss, size: drop.length, drop: drop.slice().sort(), who };
  }
  return { ...best, checked, acyclicSets };
}

// What the graph costs to hold completely: the ways in are islands, so each one is a separate trip.
function documents(g) {
  const ents = entries(g);
  const all = g.docs.map((d) => d.id);
  const reachOf = new Map(ents.map((e) => [e, reach(g.edges, [e])]));
  const cluster = all.filter((id) => ents.includes(id) === false && [...reachOf.values()].some((r) => r.has(id)));
  const anyOf = ents.filter((e) => cluster.every((c) => reachOf.get(e).has(c)));
  let need = ents.length;
  let cover = null;
  for (let k = 1; k <= ents.length && !cover; k++) {
    for (const combo of combinations(ents, k)) {
      const u = new Set();
      for (const c of combo) for (const x of reachOf.get(c)) u.add(x);
      if (u.size === all.length) { need = k; cover = combo; break; }
    }
  }
  return { waysIn: ents.length, anyOf, toEnter: anyOf.length ? 1 : null, toHoldAll: need, cover };
}

// Shortest route from what you hold to what you want, as a list of document ids.
function shortest(edges, held, want) {
  if (held.includes(want)) return [want];
  let best = null;
  const adj = adjacency(edges);
  for (const h of held) {
    const prev = new Map([[h, null]]);
    const queue = [h];
    while (queue.length) {
      const x = queue.shift();
      for (const y of adj.get(x) || []) {
        if (prev.has(y)) continue;
        prev.set(y, x);
        if (y === want) {
          const path = [y];
          let p = x;
          while (p !== null) { path.unshift(p); p = prev.get(p); }
          if (!best || path.length < best.length) best = path;
          queue.length = 0;
          break;
        }
        queue.push(y);
      }
    }
  }
  return best;
}

// Your own route, one rule at a time: if this link went, what would be left?
function routeFragility(g, held, want) {
  const path = shortest(g.edges, held, want);
  if (!path || path.length < 2) return { path, steps: [] };
  const steps = path.slice(1).map((to, i) => {
    const from = path[i];
    const rest = g.edges.filter((e) => !(e.from === from && e.to === to));
    return { from, to, alt: shortest(rest, held, want) };
  });
  return { path, steps };
}

function report(g, cyc, held, want) {
  return {
    impact: impact(g, cyc),
    min: minRuleChange(g, cyc),
    kindest: kindestFix(g, cyc, 8),
    documents: documents(g),
    route: routeFragility(g, held || [], want),
  };
}

const api = { MAXLEN, key, edgesAfter, reach, cycles, entries, isAcyclic, impact, minRuleChange, kindestFix, documents, shortest, routeFragility, report };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.Breakpoint = api;
})(typeof self !== "undefined" ? self : this);
