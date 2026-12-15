# Deadlock

Indian paperwork asks for other paperwork. Aadhaar accepts a passport, a passport accepts Aadhaar, PAN accepts both, and the voter ID form accepts all three. Anyone who holds none of them can read the lists and go in circles.

Deadlock puts those official lists into a graph and asks four questions:

1. Are there loops?
2. Which documents are a way in from outside the loops?
3. What is the shortest route from the documents I hold to the one I want?
4. If I lose one document, can I get it back, and what else is stranded?
5. What would it take to end the loops, and what does each official rule hold up?

It is a small web page: tick what you hold, pick what you want, read the answer. The graph is drawn next to it.

## What it would take

The fifth question is the one a person cannot answer and an official should: the loops are not a bug in one list, they are the shape of all five. `public/breakpoint.js` takes the same graph the Cypher queries return and asks what happens when a rule goes away.

- **The fewest rule changes that end every loop is eight of the seventeen links inside the group.** Every acyclic subgraph has a topological order, so trying all 120 orders of the five documents finds the smallest set of links to drop. The result is then checked the slow way: all 41,226 sets of seven or fewer links are tried, and not one of them leaves zero loops.
- **No rule change is free.** Of the fixes that do end every loop, the kindest eight still cost two routes: someone holding only a ration card, or only an MGNREGA job card, can no longer reach a voter ID.
- **No document can break a loop.** Adding a link never removes a cycle, so the circle can only be ended by changing rules, never by adding papers. The tests add all 156 missing links one at a time and check that every one of the 42 loops survives.
- **For a person the answer is different and smaller.** One document from outside the group is enough to get in, and any of the eight works. Holding all thirteen takes eight, because nothing inside the graph issues the eight ways in.
- **One link is a single door.** Land records are accepted for voter ID and for nothing else here: drop that one rule and someone holding only a land record reaches nothing.

The panel on the page lets you tick links off and watch the loop count fall. That is a preview, not a change to the published data. The numbers above are also asserted in the tests, so a wrong count fails the build.

## How Relate is used

The whole data model is in a Relate store, and every answer comes from a Cypher query on it.

- **Store mode, two ways, same data and same Cypher:**
  - *Embedded file store* (`data/deadlock.rl`, opened with the `@relate/relate` Node package). It is committed in this repo. `npm run build-store` regenerates it from `data/graph.json`. `npm start` serves the page and the tests and `npm run check` run against it. We chose it as the persistent store because the data is small, read-only at run time and has to open offline for a judge.
  - *In-browser WebAssembly engine* (`@relate/relate-wasm`, in `public/relate/`). The live demo runs this, because the Relate native library needs a newer system library than serverless hosts such as Vercel provide, so the file store cannot run there. A worker in the page loads `public/graph.json` into an in-memory Relate store and runs the same queries. Nothing is sent to a server. `npm run build-web` copies the engine and the graph into `public/`.
  - Both modes use one analysis file, `public/core.js`.
- **Graph:** `(:Doc)-[:ACCEPTED_FOR {source, as}]->(:Doc)`. An edge from X to Y means X is on an official list of documents accepted when applying for Y. `source` points to a `(:Source)` node with the official URL.
- **Loops:** `MATCH p = (x:Doc)-[:ACCEPTED_FOR*2..5]->(x)` (rotations and repeats removed in `public/core.js`).
- **Reachability:** variable-length path matches from the documents you hold.
- **Routes:** `shortestPath` between a held document and the wanted one.
- **Loss test:** reachability again, with one held document removed.
- **Rule impact:** no new query. It works on the documents and edges the four queries above return, and a test asserts its cycle count matches the Cypher loop match exactly, so the two cannot drift apart.

See `public/core.js` for every query.

## Run it

Needs Node.js 18 or later.

```bash
npm install
npm start          # http://localhost:3000
npm test           # 18 tests: data integrity, loops, routes, loss test, rule impact
npm run check      # prints counts and a sample query from the store
```

No API keys, no account, no network calls at run time. The page keeps your ticks in your browser's local storage only. You can also open a link such as `/?held=utility_bill&want=pan`.

## What the data says

13 documents and 34 edges, each with an official source. The sources are:

| Source | Used for |
| --- | --- |
| [UIDAI list of acceptable supporting documents](https://backend.uidai.gov.in/get/files/media/document/2026-10/valid_documents_list.pdf) | what Aadhaar enrolment accepts |
| [Income Tax Department PAN FAQ](https://www.incometaxindia.gov.in/w/what-documents-will-serve-as-proof-of-identity-in-case-of-individual/huf-hindu-undivided-family-applicants-) | what a PAN application accepts as proof of identity |
| [Passport Seva proof of address list](https://www.passportindia.gov.in/psp/ListDocuments) | what a passport application accepts as address proof |
| [Election Commission Form 6](https://voters.eci.gov.in/formspdf/Form_6_English.pdf) | what a new voter registration accepts as age and residence proof |
| [RBI Commercial Banks KYC Directions, 2025 (updated 27 Nov 2026)](https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13141) | what a bank accepts as an officially valid document |

Snapshot date: 2026-12-10. The same date is stored in the Relate store.

Result: 42 distinct loops of up to 5 documents run through five documents (Aadhaar, PAN, passport, voter ID, bank account). Eight documents outside that group each lead into it: birth certificate, driving licence, land records, MGNREGA job card, ration card, rent lease deed, school certificate and utility bill. These "ways in" have no incoming edge because only five application types are modelled and we have no sourced rule for how they are issued, so we do not model one. That is a limit of the model, not a finding about India. For someone who holds none of the thirteen documents nothing in the graph is reachable.

## Try these

With `npm start`, open these links (also buttons on the page):

- `/?held=utility_bill&want=pan` gives Utility bill → Passport → PAN card, each step with its source.
- `/?held=ration_card&want=voter_id` gives Ration card → PAN card → Voter ID. Click the ration card line under "If you lose one": five documents turn red, because nothing issues a ration card inside this graph.
- `/?held=aadhaar,pan,passport,voter_id,bank_account&want=birth_certificate`: holding all five loop documents. None of them leads out of the loop group, so a birth certificate cannot be reached from them. Losing any one of them is recoverable from the other four, but losing all five is not recoverable from the graph.
- `/?held=land_records&want=pan`: the route is Land records → Voter ID → PAN card, and under "What it would take" the first step is the only door a land record opens. Drop that link in the panel and the route is gone.
- `/?held=utility_bill&want=pan&drop=bank_account%3Eaadhaar,pan%3Eaadhaar,passport%3Eaadhaar,passport%3Ebank_account,voter_id%3Eaadhaar,voter_id%3Ebank_account,voter_id%3Epan,voter_id%3Epassport`: the eight-link fix already ticked, for a screenshot or a demo. The loop count reads zero.

Expected counts, from `npm test`: 13 documents, 34 edges, 42 loops (8 of length 2, 12 of length 3, 14 of length 4, 8 of length 5).

## Limits

- A link means "on the accepted list". The 42 loops are paths through the graph, not 42 separate real-world situations; they all sit in one tightly linked group of five. Real applications usually need one document from each category (identity, address, date of birth), and some lists have conditions (for example, only certain banks' passbooks count for a passport). The `as` text on each edge keeps the category. Deadlock shows the paper trail, not an eligibility ruling.
- Only these five application types are modelled. How the eight ways-in documents (and a driving licence, for example) are themselves issued is left out because we did not source it.
- Shortest route means fewest document-to-document steps. It says nothing about appointment times, fees or how long an office takes.
- The loss test models losing access to a paper, not a document being cancelled in law.
- Rules change. Check the source before relying on an edge. The RBI source is the 2025 Directions, which replaced the 2016 Master Direction; its OVD list was read on 2026-12-10.
- Edges are only ever added from an official document. We did not infer any rule.
- The rule impact panel is a what-if: it takes published rules away to show what each one holds up. It never changes the data, and a real change in a list would still have to be read off the source.

## AI use

This project was built with AI coding assistance (an AI agent wrote the code and drafted this README under the direction of the project owner). Facts about documents come only from the official sources above. The tests check that every edge has a source and that the committed store matches `data/graph.json`. The owner is responsible for the result.

## Licence

MIT. Relate itself is Apache-2.0.
