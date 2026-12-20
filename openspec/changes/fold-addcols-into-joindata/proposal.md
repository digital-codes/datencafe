# Proposal

## Why

The workbench carries two conceptually redundant two-input combine nodes:
`addcols` is an inner join on an implicit row index (positional zip with a
per-column merge picker), while `joindata` is the keyed merge (inner/left/
outer). They overlap whenever both inputs share a complete, identically
ordered key column. The teaching material compounds the confusion: prompts
and recipes never mention `joindata` (0 occurrences), and the one recipe
note still teaches the removed `addcols` arithmetic "Add-chain" workaround
(stale against the merge-only spec). Folding the index capability into
`joindata` leaves one combine node without losing any present capability
(keyed merges AND keyless row-aligned glue).

## What Changes

- **BREAKING** The `addcols` node class is removed: `src/classes/AddCols.ts`
  deleted, NodeFactory case and the static port map row in `WorkFlow.vue`
  dropped, `src/assets/nodes/nodeTypes.json` entry removed. Saved designs
  carrying an `addcols` classname are no longer valid under the catalog
  validation (no compatibility shim — owner decision); all example stories
  in the repo are migrated in this change.
- `joindata` gains a method option `keys | index`. `keys` is the default and
  keeps today's behaviour exactly (First/Second key roles, inner/left/outer
  merge). `index` is the implicit-index combine: a `0..n-1` helper key is
  built on both frames, merged inner, the helper column dropped, and the
  output columns picked with the current addcols semantics (shared columns:
  Ignore / Only-A / Only-B / Append; one-sided columns `col_A`/`col_B`:
  Ignore / Append; duplicate output names get deterministic suffixes). The
  same-row-count requirement is kept — a mismatch defers without publishing
  (parity with addcols as-built behavior).
- Catalog texts (`nodeTypes.json`): the `addcols` entry is removed and
  `joindata`'s `function`/en/de texts are rewritten to state both modes,
  their row-alignment requirement and their limits (no aggregation, no
  literal columns). The lingering Add/Sub/Mul/Div mention in the addcols
  en/de texts disappears with the entry.
- Example stories migrate: `story1.json`, `a4.json`, `a5.json`,
  `alter-4x.json`, `story-tpKa1.json` — `classname` becomes `joindata`,
  configs are rebuilt into the joindata option shape (`method=index`, then
  the per-column picker; legacy Add/Sub/Mul/Div currents map to `Ignore`),
  and each story's expected outputs are re-verified against the joindata
  engine.
- Recipes de/en adapt: the stale `addcols`-Add-chain note is rewritten —
  totals across schema-identical files stay on `addrows` + aggregation;
  row-aligned column combination is taught as `joindata` index mode, keyed
  row matching as `joindata` keys mode. Pinned recipe test assertions
  update accordingly.

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `data-engine`: the "AddCols merges columns only" requirement is removed
  (REMOVED); a new "JoinData implicit-index combine" requirement is added
  (ADDED) next to the existing keyed-join scenario.
- `agent-assistant`: "Catalog fidelity" (MODIFIED — one combine node, keys +
  index modes described with their limits) and "Multi-file totals recipe"
  (MODIFIED — warning text no longer mentions the removed addcols chains)
  change.

## Impact

- Code: `src/classes/JoinData.ts` (index mode), delete `src/classes/
  AddCols.ts`, `src/services/NodeFactory.ts`, `src/components/WorkFlow.vue`
  (port map), `src/assets/nodes/nodeTypes.json`.
- Data: the five example story JSONs above.
- Teachings/tests: `recipes.de.json`/`recipes.en.json`,
  `tests/agentRecipes.test.ts`, `tests/dfOps.test.ts` (addcols block becomes
  a joindata index-mode block), plus the addcols-asserting parts of design/
  import/flow tests (fixtures migrate to `joindata`).
- Docs: `docs/agent-assistant.md`, `README.md`, `docs/pipeline-dag.md`,
  `docs/design-json.md` (only where they name addcols).
- No PHP, no deployment, no dataset/search changes.
