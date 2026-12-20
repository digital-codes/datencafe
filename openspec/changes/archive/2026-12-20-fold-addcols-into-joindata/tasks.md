# Tasks

Validation gates for this change: `npx vue-tsc --noEmit` and `npx vitest
run` green; `npx tsc -p tsconfig.json --noEmit` 0; the repo story set
loads with the migrated classnames.

## 1. Node fold (datencafe)

- [x] 1.1 `src/classes/JoinData.ts`: add the `method` option
  (`keys` default first entry, `index` second), keep the keyed layout
  options intact, and rebuild index-mode options with the per-column
  picker (shared: Ignore/Only-A/Only-B/Append; one-sided `col_A`/`col_B`:
  Ignore/Append); method switch rebuilds with fresh currents — verify:
  unit test in 2.x green for both layouts
- [x] 1.2 `src/classes/JoinData.ts`: implement the index-mode engine —
  helper row-position key on both frames, `dfd.merge(…, how: "inner", on:
  [key])`, drop the helper column, pick output series with the addcols
  pushSeries logic (deterministic dedupe suffixes), row-count mismatch
  defers without publishing — verify: parity test against recorded
  addcols outputs (same inputs → identical rows + column order)
- [x] 1.3 Delete `src/classes/AddCols.ts`; remove the import/case in
  `src/services/NodeFactory.ts` and the `addcols` entry in the static
  port map in `src/components/WorkFlow.vue` — verify: `grep -rn
  "addcols\|AddCols" src/classes src/services src/components` returns no
  live-code hits
- [x] 1.4 `src/assets/nodes/nodeTypes.json`: remove the `addcols` entry;
  rewrite `joindata.function`, `joindata.en.info`, `joindata.de.info` to
  describe both methods with the row-alignment requirement and the no-
  aggregation/no-literal limits — verify: NodeSel palette shows only
  `joindata`; designOps digest line for joindata carries the new
  function text (unit-asserted in the catalog tests)

## 2. Engine tests (datencafe)

- [x] 2.1 `tests/dfOps.test.ts`: replace the `addcols merge-only` block
  with a joindata index-mode block — equal-frames parity (old addcols
  outputs recorded before deletion), one-sided `col_A`/`col_B` marker,
  mismatch defers, method default `keys` (keyed merge unchanged) —
  verify: `npx vitest run tests/dfOps.test.ts` green
- [x] 2.2 Update the remaining addcols-asserting tests to the folded node
  (fixtures become `classname: "joindata"` with the new option shapes):
  `tests/designRoundTrip.test.ts`, `tests/designDoc.test.ts`,
  `tests/journal.test.ts`, `tests/flowLayout.test.ts`,
  `tests/geoCatalog.test.ts`, `tests/agentSession.test.ts`,
  `tests/agentModelSession.test.ts` (scope: only the addcols references
  found by grep) — verify: `npx vitest run` full suite green

## 3. Story migration (datencafe)

- [x] 3.1 Migrate the five example stories via a one-shot transform:
  `public/assets/stories/story1.json`, `a4.json`, `a5.json`,
  `alter-4x.json`, `story-tpKa1.json` — `classname` → `joindata`, config
  options rebuilt (first entry `method=index`, per-column picker;
  legacy Add/Sub/Mul/Div currents → `Ignore`, Only-A/Only-B/Append
  preserved) — verify: each story's JSON parses with the new shape and
  `grep -l '"classname": "addcols"' public/assets/stories/` returns
  nothing
- [x] 3.2 Re-derive the expected outputs of story1 (arithmetic `Add`/
  `Sub` currents no longer exist): either rebuild that branch with a
  dfops node (element-wise arithmetic successor) or relabel the expected
  columns to the Ignore-default merge output — decision recorded in the
  story notes; verify: the story's stored/expected data section matches a
  fresh run of the migrated graph

## 4. Teaching (datencafe)

- [x] 4.1 `src/assets/agent/recipes.de.json` + `recipes.en.json`: rewrite
  the stale `addcols`-Add-chain note — totals recipe keeps
  `addrows` + aggregation; row-aligned combination taught as `joindata`
  index mode (identical row counts AND key order required), keyed
  matching as `keys` mode; texts 1:1 aligned — verify: `grep -rn
  "addcols" src/assets/agent/` empty; `npx vitest run
  tests/agentRecipes.test.ts` green after updating its pinned
  assertions
- [x] 4.2 Node description texts live only in `nodeTypes.json` (done in
  1.4): double-check the designOps digest and NODE CATALOG anchor render
  the new joindata wording inside one tool result — verify: catalog
  digest test in the agent model-session suite reflects the folded
  catalog

## 5. Docs (datencafe)

- [x] 5.1 Update living docs where `addcols` appears:
  `docs/agent-assistant.md`, `README.md`, `docs/pipeline-dag.md`,
  `docs/design-json.md` (node-shape section, if it names addcols);
  historical records (`docs/node-function-review.md`,
  `docs/phase-07-notes.md`, dated eval reports) stay untouched — verify:
  `grep -rn "addcols" docs/agent-assistant.md README.md
  docs/pipeline-dag.md docs/design-json.md` empty
- [x] 5.2 Spec deltas apply at archive time (dataset untouched; only
  data-engine + agent-assistant deltas in this change) — verify:
  `openspec validate fold-addcols-into-joindata` 0 issues (now), clean
  merge at archive

## 6. Verification (datencafe)

- [x] 6.1 Full gates: `npx vue-tsc --noEmit`, `npx vitest run` (suite
  green, only expected test-file rewrites), `npx tsc -p tsconfig.json
  --noEmit` 0 — verify: commands exit 0
- [x] 6.2 Manual dev-app smoke: create two small CSV loads, attach a
  joindata node, switch method to index, pick roles, confirm the
  tableplot shows the row-aligned combination; switch method back to
  keys and confirm First/Second merge still works — verify: observed in
  the running dev server (npm run dev), screenshot note in docs/todo.md
  DONE record
