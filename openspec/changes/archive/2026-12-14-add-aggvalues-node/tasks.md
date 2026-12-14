# Tasks

## 1. Aggregation node core (datencafe)

- [x] 1.1 Add `src/classes/AggValues.ts` (template `src/classes/GrpItems.ts`): one input port A, schema-driven per-column role options (numeric columns: `Group`/`Ignore`/`Sum`/`Count`/`Min`/`Max`/`Mean`/`Median`, non-numeric: `Group`/`Ignore` only), node-level `fillna` select (`0`/`Backfill`/`Forwardfill`, default `0`) applied to every aggregate column before the aggregate, defaults string→`Group` numeric→`Sum`, `restoreCurrents` + `rerunning` import contract, node-local group helper (keys in first-appearance order, Count = row count, numeric aggregates NaN-filled per strategy then computed, no `Group` set → empty output) — verify with new `tests/aggValues.test.ts` covering the data-engine delta scenarios (totals over two keys, Group/Ignore roles, no aggregate choices for string columns, zero-fill sums/mean/backfill-forwardfill propagation, keys untouched, default `0`, empty output without Group, schema defaults)
- [x] 1.2 Register the class: `case "aggvalues"` in `src/services/NodeFactory.ts`, `aggvalues: ["A"]` in the INPUT_PORTS map of `getCatalog` in `src/components/WorkFlow.vue`, and an `aggvalues` entry in `src/assets/nodes/nodeTypes.json` (group `processing`, `expert: true` — advanced/palette-hidden like `selrows` and the geo classes —, thumb `/img/widgets/AggregateColumns.png`, en/de label "Aggregate values (GROUP BY)" / "Werte aggregieren (GROUP BY)" with the SQL-style info text) — verify the node appears in the palette and `getCatalog` digest (`npx vitest run tests/agentSession.test.ts`)

## 2. Catalog text corrections (datencafe)

- [x] 2.1 Rewrite the `grpitems` and `addcols` info texts (en + de) in `src/assets/nodes/nodeTypes.json` per design decision 7 (grpitems = distinct-value list, NOT aggregation; addcols = row-aligned two-input combiner, exact row-count requirement, no constant/literal columns) and mirror the node list if the README node table exists — verify via `npx vitest run tests/agentSession.test.ts tests/agentModelSession.test.ts` and reading the digest in the agent catalog output
- [x] 2.2 Update `docs/agent-assistant.md` schema-dependent node list (add `aggvalues`, keep `grpitems` marked as distinct-values helper) — verify the doc matches `nodeTypes.json` entries
- [x] 2.3 Note in `docs/agent-assistant.md` (or the README node list, if present) that `aggvalues` fills missing aggregate values via its `fillna` option (`0`/`Backfill`/`Forwardfill`, default `0`) — verify the documented knobs match the option ids in `getState`

## 3. Recipe and agent fixtures (datencafe)

- [x] 3.1 Add recipe `multi-file-union-totals` (en base in `src/assets/agent/recipes.en.json`, de override in `src/assets/agent/recipes.de.json`): per-file loadcsv (reuse loaders, real columns via getPreview) → addrows chain → aggvalues with explicit roles (fill strategy default `0`; notes name `Backfill`/`Forwardfill` for sparse columns) → tableplot → getPreview cross-check; notes carry the addcols Add-chain precondition (identical row counts AND key order) and the "grpitems is not an aggregation" warning — verify with new assertions in `tests/agentRecipes.test.ts` (id listed, steps mention addrows/aggvalues/tableplot, notes contain the precondition and the fillna choices)
- [x] 3.2 Extend agent fixtures and round-trip coverage: `aggvalues: ["A"]` in the port maps of `tests/agentSession.test.ts` and `tests/agentModelSession.test.ts`; add an `aggvalues` case to `tests/designRoundTrip.test.ts` (factory + saved-selection restore like grpitems) — verify with `npx vitest run tests/agentSession.test.ts tests/agentModelSession.test.ts tests/designRoundTrip.test.ts`

## 4. Integration verification (datencafe)

- [x] 4.1 Run the full gate: `npm run typecheck` and `npm test` in the datencafe repo — all green
- [x] 4.2 Manual smoke (dev server): the owner flow — 4 Altersstruktur loadcsv nodes (urls from `public/data/good.json`) → 3 addrows → aggvalues (Stadtteil+Jahr Group, Personen/männlich/weiblich Sum) → tableplot; compare one (Stadtteil, Jahr) total against the summed source rows via getPreview — observable behavior matches the totals spec scenario

## Workflow follow-up

- After all tracked tasks: run the documentation consistency crosscheck (grep for old "Groups rows by column(s) and aggregates" claims and stale addcols wording) before archiving.
- Archive the change after the owner reviews the smoke result.

## 5. Owner follow-ups (2026-12-14, tpKa1 story rework)

- [x] 5.1 `src/classes/SelRows.ts`: phase-07 import contract (defer instead of clearing on missing inputs; rebuild when the stored option list is incomplete and restore mode/columns/filter with a re-synced filter list; one re-run after a restored rebuild) — regression-tested in `tests/importContract.test.ts` (self-heal + defer scenarios)
- [x] 5.2 `src/classes/RenameCols.ts`: stored EMPTY rename targets (drops) survive the rebuild — regression: drop-survival case in `tests/importContract.test.ts`
- [x] 5.3 Rework `public/assets/stories/story-tpKa1.json`: addrows stack (N15/N46/N47) + `aggvalues` N18 (Stadtteil+Jahr Group, Personen Sum) replaces the addcols-Add chain, loaders carry preset url currents, clean one-entry-per-node data section — verified headless against the real `tpKa1/*.csv` fixtures (totals match source sums for all 405 keys; filtered 'Fläche/Person' path correct) and via `tests/storyAssets.test.ts`
