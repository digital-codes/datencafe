# Proposal

## Why

The agent (and hand users) cannot aggregate data in datencafe: there is no
GROUP-BY node. `grpitems` only emits the distinct values of ONE column (a
value-list helper for SelectRows), while its catalog text claims it "groups
rows and aggregates". A live owner flow (totals per Stadtteil+Jahr over the
4 Altersstruktur CSV files) failed on exactly this mismatch: the plan
invented two capabilities the nodes do not have (grpitems aggregation,
addcols constant columns), was approved, then dead-ended mid-build.
Row-aligned `addcols` Add-chains can fake totals only under strict
preconditions (identical row counts AND order in every input) and fail
silently otherwise.

## What Changes

- **New processing node `aggvalues`** (SQL-style "SELECT keys, AGG(...) FROM t
  GROUP BY keys"): after data is connected, EVERY input column gets one
  select with role
  - `Group` — key column, kept as-is (multiple columns may be Group — that
    is the "categories to group on" configuration)
  - `Ignore` — dropped from the output
  - `Sum`, `Count`, `Min`, `Max`, `Mean`, `Median` — aggregates, exposed ONLY
    for numeric columns (string columns see Group/Ignore only). Each
    non-key column is either aggregated or dropped; no carry-through of raw
    row values (owner review: a carried "first row" value is indistinguishable
    from a computed aggregate).
- **Node-level missing-value strategy `fillna`** with the choices `0`,
  `Backfill`, `Forwardfill`, applied to ALL aggregate (value) columns before
  the aggregate is computed; `Group` columns stay untouched;
  default `0`.
  Output: one row per key group (keys in first-appearance order, then
  aggregates in input column order). No `Group` column configured → loud
  empty output. Defaults on schema arrival: string → `Group`, numeric → `Sum`.
- **Catalog description corrections** (SQL-precise, stating what a node does
  AND cannot do): `grpitems` is a distinct-value list (like `selvalues`, no
  aggregation); `addcols` is a row-aligned two-input per-column combiner
  (Ignore/Only-A/Only-B/Append/Add/Sub/Mul/Div) that cannot create constant
  or literal columns.
- **New agent recipe `multi-file-union-totals`** (en + de): stack several
  schema-identical files via addrows chains, aggregate with `aggvalues`,
  including the row-alignment precondition note for the addcols Add-chain
  workaround.
- Out of scope: aggregation operators beyond the six listed, further missing-
  value strategies (e.g. mean/median imputation, per-column strategies), date
  or percentile aggregation, cross-tab/pivot output shapes, a literal-column
  node for tagging stacked
  rows by source file (only needed if totals per source-file category are
  wanted later), reworking the `addcols` popover, changes to `grpitems`
  behaviour or its filter recipe.

## Capabilities

### New Capabilities

(none — the aggregation node extends the existing `data-engine` capability)

### Modified Capabilities

- `data-engine`: new requirement "Group-by aggregation node" — a real
  aggregation operation (group keys + per-column aggregates with
  Group/Ignore/aggregate roles) alongside the existing distinct-values group
  helper.
- `design-exchange`: new requirement "Filter and drop preservation on import"
  (owner follow-up while reworking the tpKa1 example: the row-filter node
  honours the phase-07 defer/rebuild/restore contract and self-heals wiped
  option lists; empty rename targets — drops — survive the rebuild).
- `agent-assistant`: new requirement "Catalog fidelity and totals recipe" —
  catalog texts must state the real (and absent) capabilities of schema-
  dependent nodes so plans cannot invent option semantics, and the recipe
  set gains the multi-file totals flow.

## Impact

- New `src/classes/AggValues.ts` (template: GrpItems); one factory case in
  `src/services/NodeFactory.ts`; one INPUT_PORTS line in
  `src/components/WorkFlow.vue` (getCatalog); `aggvalues` entry in
  `src/assets/nodes/nodeTypes.json` (palette + agent catalog pick it up
  automatically); updated texts for `grpitems`/`addcols`; recipe additions in
  `src/assets/agent/recipes.en.json`/`recipes.de.json`; agent port-map
  fixtures in `tests/agentSession.test.ts`/`tests/agentModelSession.test.ts`;
  new unit tests for the aggregation semantics; docs refresh
  (`docs/agent-assistant.md` schema-dependent list, README node list).
- No dependency changes: grouping is implemented in the node on dflib
  primitives (`count/mean/min/max/median`, Series `sum`), stable output wire
  format (array of row objects) preserved.
- Note on the project rule "Documents in German": node option/UI texts stay
  localized en/de as today; agent prompts/recipes ship en base + de override.
