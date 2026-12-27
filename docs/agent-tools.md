# Agent tools and recipes — functional reference

Precise functional documentation of everything the agent model can call
(the tool layer), the run protocol around it, and the curated recipes.
Source references point at the defining symbols instead of pasting code.

Related reading: docs/agent-assistant.md (architecture, run stages,
engines, history), openspec/specs/agent-assistant (normative behaviour).

## 1. Reading path

| piece | source |
|---|---|
| tool registry + manifests + dispatch | `src/services/agentTools.ts` (`buildTools`, `executeTool`, `manifests`, `openAITools`) |
| run loop / wire / caps / guards | `src/services/agent.ts` (`useAgent.send`, `buildWire`, `native tool-calling path`, `runExtractedCalls`, `sendJsonFallback`) |
| design seam (validated writes/reads) | `src/components/WorkFlow.vue` `designOps.register({...})` over `src/services/designOps.ts` |
| prompt layer (what the model reads) | `src/services/agentPrompts.ts` + `src/assets/agent/prompts.{en,de}.json` |
| recipes registry + serving | `src/assets/agent/recipes.en.json`, `agentTools.ts` (`setRecipes`, `listRecipes`, `getRecipeById`) |
| dataset detail + provenance | `agentTools.ts` (`get_dataset`, `datasetResourceLines`, `noteResultUrls`), `src/services/urlProvenance.ts` |
| loader label pair | `src/services/loaderLabel.ts` |
| geometry of the canvas | `src/components/WorkFlow.vue` (`getCatalog`/`catalogEntries`, `getPorts`, `connectNode`, wire edge validation) |

The loop is CLIENT-side: the page owns the graph, the relay
(`public/php/agentChat.php`) is a stateless OpenAI-compatible proxy.
Every tool call the model issues is dispatched through
`executeTool(name, args, ctx)`; `ctx.writeAllowed` gates the write set.

## 2. Tool reference

16 registered tools. Writes are gated on an approved plan card (any
approval chip) or the single-direct-op allowance; read tools execute up
to `config.maxReadCallsPerTurn` (default 3) per model turn, writes one
per turn. Sources: tool list in `buildTools()`; gate set `WRITE_TOOLS`
in `agent.ts`; turn-cap logic in the native tool path of `send()`.

### 2.1 Reads on the design

- **getCatalog** — two-tier node catalog, CACHED per class per run.
  Without arguments: the BRIEF digest of every implemented class
  (bounded 110-char lines, no fn text) plus input port kinds and output
  kind. With `classid: string`: that one class's FULL entry including
  the bounded `function` (fn:) contract — ONCE per class; a repeat is
  refused (the contract already rides the history). Unknown classid
  fails with the registered ids. Source: `WorkFlow.vue catalogEntries()`,
  `designOps.ts boundCatalogBrief/boundCatalogInfo/boundCatalogFunction`.
- **getState** — live pipeline state, model-facing SLIM: real node ids
  + classnames, per-node option ids + current values (no label/type
  display strings, no empty sigs/specs, NO journal), warnings (load
  failures, label misuse), edges. The state anchor restates the ids
  each turn; the harness injects a fresh slim snapshot whenever the
  design changed (user or agent edits).
- **getPreview** — first 5 rows (10 items) of a node's stored data with
  inferred column names and dtypes; geo FeatureCollections preview
  feature properties. Bounded preview is the context contract, not a
  clip. Source: `WorkFlow.vue getPreview()`.

### 2.2 Dataset discovery reads

- **search_datasets** — hybrid vector/trigram search over the imported
  Postgres index (default), live CKAN portals or the anonymous
  GENESIS-Online search on demand (`where = "portal"`,
  `portal = "destatis"`); facet filters ride the active scope chips plus the (searching is
  structured-only: the server restricts DB result sets to the
  loader-backed kinds — csv/json/geojson/xlsx/shapezip/wfs — and the
  GovData live scope OR-unions them unconditionally;
  structured-only-search),
  explicit arguments. Returns dataset cards (title, notes, license,
  format, portal, `datasetId`). While a DATASET LOCK stands
  (add-dataset-discovery-lock: the user accepted a selection card or a
  standalone-search selection), searching is REFUSED harness-side with
  the `discoveryLocked` note naming the whole selection and
  no upstream query — a user-instructed re-search ("suche neu") unlocks
  at run start. Source: `agentTools.ts`
  `search_datasets` execute + `facets.ts`-backed filter merge; backend
  contract in openspec/specs/dataset-search (the endpoint also serves
  the anonymous public path used by the standalone search surface;
  anonymous searches ride the hourly embedding budget `[SEARCH]
  embHourlyCap` (429 over budget), valid JWTs are unlimited).
- **find_related_datasets** — siblings / similar / equivalents for one
  search-result document id (combination/comparison teaching); server
  endpoint in `public/php/agentRelated.php` + `relatedLib.php`.
- **get_dataset** — one dataset's detail as a COMPACT numeric-page
  envelope: header (`id/title/total/from/count`) + one line per resource
  (`title | format | url`), arguments `id`, `portal?`, `from?`, `count?`
  (default `config.datasetPageSize` = 25, hard cap 200, numeric only —
  never mid-text truncation). Every served url registers provenance on
  all pages. While a DATASET LOCK stands (add-dataset-discovery-lock),
  ANY dataset of the locked selection (an accepted selection card or a
  standalone-search selection) is served from its cached per-dataset
  envelope (`fromCache: true`, byte-stable, no backend round-trip); a
  foreign dataset id is refused while locked. Source:
  `agentTools.ts get_dataset` +
  `datasetResourceLines()`/`setDatasetPageDefaults()`.
- **peek_dataset** — fetch one candidate URL WITHOUT creating a node;
  reports columns, dtypes, 3 sample rows; also anchors provenance.
- **get_genesis_data** — GENESIS table by exact code (e.g.
  `61111-0001`): long-format preview + a same-origin loader URL
  (service=json, ffcsv tokens; oversized tables arrive as year windows,
  see openspec/specs/dataset-search "Server-gated data path").

### 2.3 Writes (plan-gated)

All writes run through the same validated paths as manual edits, journaled
with the actor, undoable step by step
(`src/services/journal.ts`; spec: Single change journal).

- **addNode** — create a node of a catalog class; returns the real id
  (later plan steps address the `name` symbol, mapped by
  `executePlanCard`'s idMap).
- **configureNode** — set option currents by option id
  (`{id, currents}`); ids/values validated against the live option list
  (`mapCurrents` in `designOps.ts`); loader `url` options pass the
  provenance gate (`src/services/urlProvenance.ts` — only tracked
  sources: search/detail/related/peek results, curated catalogue, user
  pasted links, configured loader urls).
- **connectNode** — edge between two nodes with port validation
  (single occupancy, `validatePort`).
- **removeNode** — remove one node (its edges go away with it); valid
  plan-card step since 2026-12-21.
- **removeEdge** — remove ONE edge by id or by from/to pair; valid
  plan-card step.
- ~~revertDesign~~ **RETIRED from the model surface** (2026-12-22; owner
  decision — history handling is not the model's job): removals ride
  precise `removeNode`/`removeEdge` instructions by id/name; the
  toolbar journal/undo stays with the user.

### 2.4 Skills layer

- **list_recipes** — read-only list of the curated recipes
  (`id | title | summary`).
- **get_recipe** — one recipe's goal + ordered steps + notes; the model
  follows it step by step. See section 4.

### 2.5 Deterministic plan execution (the chip, not a tool)

Plan cards are machine-actionable: `{n, tool, arguments}` steps among
`addNode / configureNode / connectNode / removeNode / removeEdge`,
whole-plan pre-write validation (unknown class, dangling targets,
removeNode/removeEdge references), execution through the same
`executeTool` paths, stop at the first failing step, ONE summary
message, zero model calls during execution. Source: `agent.ts`
`parsePlanSteps`, `validatePlanSteps`, `executePlanCard`; tests
`tests/planExecutor.test.ts`.

## 3. Run protocol guards (around the tools)

- per-turn caps: reads ≤ `maxReadCallsPerTurn` (3), writes 1; excess
  calls get the actionable `texts.skipNote` (re-issued next turn); the
  relay synthesises `[skipped]` wire answers for any un-answered call id
  (`mistralSanitizeMessages` in the relay).
- deterministic-read repeat guard (`repeatGuard`, `SAME_CALL_CAP`).
- no-progress/oscillation write guards (`writeGate`, `progressStep`,
  `designFingerprint`) with the loopStop/toolErrorStop honest stops.
- text-only backends: strict-JSON fallback (`sendJsonFallback`) with the
  "tools unavailable this turn" note on the flip wire.
- coverage contract: the `get_dataset` resource pin UNIONS pages and the
  ALL-files gate is INTENT-gated per run (`coverageIntent`); harness
  messages come from prompt templates without verbatim counts.
- degradation honesty: backend busy wrappers, budget stop, relay errors
  surface as locale notes; `capDebug` (`src/services/capDebug.ts`) can
  alert every clipped surface with code site + settings when
  `config.ini [DEBUG] debug=true` (echoed by the relay).

## 4. Recipes (curated runs)

Registry: `src/assets/agent/recipes.en.json` (single-language English
set; the de file stays empty as an override placeholder and the loader
serves English for every locale — `agentPrompts.ts initModelSurface`).
Serving paths: `list_recipes`/`get_recipe` tools; autosurfacing on
trigger nodes (`recipeHintMessage`, `ADD_NODE_HINTS = { datainfo:
"dataset-stats-table" }`); the plan stage teaches using recipes. Tests:
`tests/agentRecipes.test.ts` pins ids, bounded shape and step content.

| id | run semantics |
|---|---|
| filter-by-data-class | pick ONE class value (port B value list via selvalues) → selrows filter → chart/table; the drop rule (renamecols empty target) removes the filter column before charting |
| random-demo-with-trend | randomgen (running) → lineplot, linregress for the trend — no dataset needed |
| dataset-stats-table | datainfo per-column statistics → tableplot; covers the datainfo-fill default (0 = off) |
| geojson-wrapped-in-json | loadgeo for FeatureCollections even when the file ends in .json; loadjson refuses geo (captured warning) |
| show-geo-map | loadgeo/derived featureset → pointmap with popups; data nodes stay built |
| drop-or-rename-columns | renamecols per column: new name renames, EMPTY target DROPS (the drop rule) |
| multi-file-union-totals | one loader per resource → addrows stack → aggvalues (Sum/Group) → totals table + charts; label column per loader enables grouping |
| points-from-table | geocreate from property table + coordinate table (lat/lon options after both ports feed) → pointmap |

Recipes state REAL node semantics only (they were re-taught against the
fn: texts when addcols folded into joindata) — the catalog contract in
agent-assistant "Catalog fidelity" applies to them likewise.

## 5. Test map

| area | tests |
|---|---|
| tool dispatch + gates | `tests/agentTools.test.ts` |
| plan executor + removals | `tests/planExecutor.test.ts` |
| loop protocol (salvo, skips, unknown tool, text-only) | `tests/agentLoopHardened.test.ts`, `tests/agentLoop.test.ts` |
| dataset envelope + pagination + provenance | `tests/datasetEnvelope.test.ts`, `tests/datasetCoverage.test.ts` |
| loader label pair + misuse guard | `tests/loaderLabel.test.ts`, `tests/loaderLabelPair.test.ts` |
| prompts contract (English surface, answer language) | `tests/agentPrompts.test.ts`, `tests/planTryChip.test.ts` |
| catalog two-tier bounds | `tests/nodeTypesFunction.test.ts`, `tests/datasetEnvelope.test.ts` |
| cap-debug | `tests/agentCapDebug.test.ts` |
| pyramid display | `tests/pyramidPlot.test.ts` |
| story-level live smoke | `/tmp/opencode/storysmoke.mjs` (CDP, 22/22) |
