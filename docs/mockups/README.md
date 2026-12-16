# Agent-pane interaction mockups (design drafts, not app code)

Three self-contained HTML mockups of the assistant conversation surface.
All corpus numbers, dataset ids, portals, locations and the derived metric
values are REAL — taken from the dcaf deployment (11,310 documents,
2026-12-16) and the Karlsruhe Transparenzportal CSVs (fetched 2026-12-16).
Open them in a browser; the chip rows and the year selector are clickable.

| File | Scenario |
| ---- | -------- |
| `mockup-01-search.html` | Dataset search with facet chips: portal / location / group chips above the input, facet-overview answer for explorative questions, per-dataset grouped result cards with real counts |
| `mockup-02-combine.html` | Combination assistance: `find_related_datasets` modes (siblings / similar / equivalents), honest data-definition disclosure ("unter 12 Jahre" is not an age band), combination plan with approval chip |
| `mockup-03-analysis.html` | Derived-value analysis: Spielplatzfläche pro Kind < 12, per Stadtteil and year — table + schematic choropleth with year chips (2018/2019/2020, real values), join/derive formula and real dataset ids |

## Improvements derived from agent.log (interaction analysis)

Evidence from `/var/www/files/datencafe/agent.log` (2026-12-15/16) mapped to
the design decisions in the mockups:

1. **Explorative questions answered with arbitrary cards.**
   "was gibt es für daten" (12:01:28) returned 3 random hits ("Wetterdaten 13
   Monate rückwirkend", "Haushaltsplan …"); "Karlsruhe" (12:07:54) returned
   "LUBW Wetterdaten", "Einbahnstrassen".
   → Mockup 01: broad questions prompt a facet-overview answer (groups +
   portals + locations with counts) plus a clarifying question, instead of a
   weakest-match search dump.
2. **Sibling resources crowd out diverse results.**
   "Schulen Karlsruhe" (11:59–12:07) surfaced "Points of Interest - Schulen"
   three times (three windows of the same resource shape); "Einbahnstrassen"
   twice. The model then reformulated queries repeatedly (4 variants of
   "Schulen …" in one session).
   → Mockup 01: result cards group per CKAN dataset (siblings listed as
   format variants inside one card); facets/typeahead instead of
   paraphrase loops.
3. **Users never saw filter affordances.**
   Portal-scoped queries appear (portal=ka-tp, "Aktionsplan City",
   2026-12-16 10:22:26) but always as typed prose between assistant turns.
   (Historical note: the 2026-12-15 log also shows portal=govdata
   queries, but those 495k govdata rows were dropped from the dcaf corpus
   on account of their size — govdata is no longer a search target.)
   → Facet chips on the pane (Mockup 01), deterministically injected into
   `search_datasets` calls; the active scope is stated in chat context.
4. **Silent joins create dead branches the learner must pay for later.**
   The school-CSV merge (17:04–17:08) left N9 (joindata), N15 and N20
   (aggvalues) as dead-ended processing nodes, discovered and removed in a
   cleanup round; a rename→filter chain produced an empty preview that the
   model had to debug via getPreview.
   → Mockup 02: combination plans are explicit (which files stack vs join,
   on which keys), dead ends named in the plan; successors verified at plan
   time.
5. **Question semantics need honest handling, not forced precision.**
   "Spielplatzfläche pro Person unter 12 Jahren" cannot be computed exactly
   (age bands are <3 / 3–6 / 6–15): the assistant must disclose the
   approximation (pro-rata ×6/9) and offer alternatives — Mockup 02's
   data-hint card and Mockup 03's formula box implement this teaching
   moment.
6. **Model fallback glitch (agentChat-side, out of scope for this change).**
   An invalid model name ("Qwen/Qwen4-NICHT-EXISTIEREND-XYZ", 16:31:20) was
   retried as ITS OWN fallback before moving to the next model: fallback
   chains should skip duplicates and the pane should label "model not
   found" distinctly. Recorded for the next agentChat change.

## Consumption

These mockups inform the pending
`openspec/changes/add-faceted-dataset-search` artifacts (prompt stage texts
in `src/assets/agent/prompts.{de,en}.json`, chip UI in
`AgentPane.vue`, card grouping in `agent.ts`/`AgentPane.vue`). They are
documentation, not shipped UI; texts are the intended German surface copy.
