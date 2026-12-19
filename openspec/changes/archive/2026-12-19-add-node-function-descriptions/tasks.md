# Tasks

## 1. Inventory and classification

- [x] 1.1 Map every `nodeTypes.json` entry to its implementing class (`src/classes/*.ts`) and popover component (`src/components/popovers/`); record implemented / not-implemented and ports in a working table (change scratch notes). Verify: table covers all 44 entries, 30 implemented.
- [x] 1.2 Create `docs/node-function-review.md` with the classification three columns per class: expressible in SQL/pandas style, expressible with plot/render/stream vocabulary, not expressible (candidate: `realtime`, `pointmap` popup binding, `linregress` own-scatter) — each with reason and source pointer. Verify: document exists, lists all 30 implemented classes.

## 2. Function texts — expressible processing/loader classes

- [x] 2.1 Write `function` texts (English, SQL/pandas operational style per design decision 2 checklist) for the row/col/table processing classes: `selrows`, `selvalues`, `selcell`–flagged, `renamecols`, `addrows`, `addcols`, `joindata`, `grpitems`, `aggvalues`, `dfmath`, `bagofwords`, `datainfo` — each cross-checked against its class eval/prepareOptions + popover option ids/choices/defaults. Verify: every claim traceable to implementation or a test; option ids match the popover.
- [x] 2.2 Write `function` texts for the loader classes: `loadcsv`, `loadjson`, `loadtext`, `loadexcel`, `loadgeo`, `geocreate`, `gpcopy`, `gpmerge` (two-port contracts, CRS handling, refusal of FeatureCollections in loadjson, 1000-feature truncation, sheet option, provenance-gated urls). Verify: loader claims match `TestFetch`/`urlProvenance`-related behaviour documented in tests.
- [x] 2.3 Write `function` texts for the remaining implemented classes: display/fit classes in plot vocabulary plus NumPy-style notation where it fits (e.g. `linregress` as `np.polyfit(x, y, 1)`-style least squares over the xaxis/yaxis columns, `kmeanscluster` as iterated centroid assignment, `histoplot` as binned counts): `tableplot`, `lineplot`, `barplot`, `scatterplot`, `histoplot`, `linregress`, `kmeanscluster`, `wordcloud`, `pointmap`, `randomgen`, `realtime`. Verify: no SQL/pandas notation faked onto renderers; defaults come from the popover, not the old info texts.
- [x] 2.4 Add the nodeTypes schema test: every `implemented: true` entry has a non-empty English `function`; every `implemented: false` entry has none. Verify: `npx vitest run tests/nodeTypesFunction.test.ts` (new file) passes.

## 3. Digest and anchor transport

- [x] 3.1 Add a bounded normalizer for the function text (extend `src/services/designOps.ts` beside `boundCatalogInfo`, ~280 chars, whitespace-collapsed) and have `WorkFlow.vue getCatalog()` include `function` per class. Verify: unit test asserts the field for one implemented and one not-implemented entry and the truncation bound.
- [x] 3.2 Extend `catalogLine()`/`catalogAnchor()` to append the function text; keep the 24-entry slice; assert the full getCatalog result stays well under `maxChars` (30000). Verify: extended `tests/designOps.test.ts` + a size assertion pass; `npx vue-tsc --noEmit` clean.

## 4. Prompts

- [x] 4.1 Update `prompts.en.json` and `prompts.de.json`: system prompt clause + `getCatalog` tool description + `build` stage note directing the model to derive node semantics and configuration arguments from the per-node `function` text (not from guessed semantics or UI tone). Verify: `tests/agentPrompts`-style test (or existing prompt-loading test) green; de/en wording equivalent.

## 5. Recipes

- [x] 5.1 Align semantic wording in `recipes.en.json` and `recipes.de.json` with the new function texts (only paraphrases of node behaviour; keep counts, ids, URLs, recipe-specific verified facts like xlsxreader strip semantics). Verify: `npx vitest run tests/agentRecipes.test.ts` passes (en/de step parity per recipe).

## 6. Documentation and integration checks

- [x] 6.1 Update `docs/agent-assistant.md` (capability table row(s) referencing the function field source) and finalize `docs/node-function-review.md` (per-class status: described / plot-render-stream vocabulary / not expressible with reason). Verify: docs read consistent with nodeTypes content.
- [x] 6.2 Full gate: `npx vue-tsc --noEmit`, `npx vitest run`, and a short live-ish check that the catalog digest line for one node (e.g. `selrows`) carries the function text. Verify: suite green, vue-tsc clean; update `docs/todo.md` if any residual item appears.

## Workflow follow-up

- Owner reviews `docs/node-function-review.md` wording for the flagged classes before archive.
- Archive the change after review and the documentation consistency crosscheck.
