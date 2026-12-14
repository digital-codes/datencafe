# Design

## Context

See proposal.md — Why. Technically relevant facts:

- Single-input processing-node pattern is established: `GrpItems` /
  `RenameCols` / `SelValues` (one port `A`, `NodeSpec.PROC`, schema-driven
  options built in `updated()` behind a `specsChanged` guard, options merged
  back via `restoreCurrents`, one `rerunning` re-run for the import path,
  result published as `StorageTypes.DATAFRAME` + `UPDPREFIX` emission).
- `DcNode.dfd` (dflib) has per-column aggregates (`count/mean/min/max/median`)
  and `Series.sum()` but **no groupby**; `SelValues` shows the distinct-values
  idiom (`df.unique(col)`).
- The mixed popover renders one `current` per option (single-select);
  `addcols` proves the per-column option pattern scales to arbitrary column
  sets.
- The agent catalog (`WorkFlow.vue getCatalog` + `NodeSel.vue` palette + node
  picker) reads `nodeTypes.json` and filters `implemented !== false` (plus the
  `expert` flag), so a new class needs no further registry — but the agent
  test fixtures and `docs/agent-assistant.md` must stay in sync.
- Config `typecheck` = `vue-tsc --noEmit`, `test` = `vitest run`.

## Goals / Non-Goals

**Goals:**
- One aggregation node (`aggvalues`) with SQL-equivalent semantics:
  multiple `Group` keys, `Ignore`, and the aggregates
  Sum/Count/Min/Max/Mean/Median.
- Catalog texts that cannot be over-interpreted (stating limits explicitly).
- A recipe that turns "totals over N schema-identical files" into a standard
  agent flow.

**Non-Goals:**
- No dflib API change in this change (companion repo is outside this repo's
  edit scope; grouping starts node-local — see Decisions).
- No pivot/cross-tab output, no additional operators (e.g. First, date
  grouping, percentiles), no `grpitems` behaviour change, no `addcols`
  popover rework.

## Decisions

1. **Per-column role option instead of a multi-select "group" option.**
   Each input column gets exactly one select — numeric columns:
   `Group | Ignore | Sum | Count | Min | Max | Mean | Median`,
   non-numeric columns: `Group | Ignore` (no aggregates) — mirroring
   `addcols`. Rationale: the popover has single `current`s, this removes the
   inconsistent "column is a key AND aggregated" state entirely, and matches
   the SQL mental model (a column is either a key or an aggregate).
   Alternative (separate group multi-select + agg ops for the rest)
   rejected: needs new multi-select UI and twice the options.

2. **No `Keep` role (owner review decision, 2026-12-14).** A carry-through
   "first row of the group" value was initially planned, then cut: among
   computed aggregates an uncomputed carry-over is not identifiable as such
   (a learner cannot see WHICH row's value it repeats) while the output is
   aggregated to one row per group. Each column is either a key, an
   aggregate, or dropped. Alternative (Keep with an explicit marker in the
   output) rejected: adds schema surprises to a teaching tool for a rare
   need.

3. **Grouping implemented node-local as a pure helper** (build key strings
   from group-column values, bucket row indices in first-appearance order,
   then per column: Count → bucket length;
   Sum/Min/Max/Mean/Median → numeric values, NaNs resolved by the fill
   strategy first, empty → NaN). dflib's per-column primitives are reused so
   numbers behave identically to `datainfo`. The helper stays isolated so it
   can be upstreamed into dflib as a real `groupby` later — data-engine's
   "missing capability lives in dflib first" stays a documented follow-up,
   not silently ignored.

4. **Fill strategy as one node-level option `fillna`** (choices `0`,
   `Backfill`, `Forwardfill`, default `0`), applied to every AGGREGATE
   column before aggregation; `Group` columns stay raw. Implemented
   per column inside the same helper (0 → NaN becomes 0; forwardfill/backfill
   → propagate previous/next valid value in row order, leading/trailing NaN
   stay NaN), dflib's `fillNA(value, method: value|ffill|bfill)` semantics as
   reference. Whole-frame `df.fillNA(...)` rejected: it would also rewrite
   Group columns. Teachable consequence (documented in the recipe
   notes): with `0` the Mean denominator includes filled rows, without any
   fill strategy the node would silently skip missing values — owner asked
   for an explicit, visible strategy instead.

5. **Defaults on first schema arrival: string → `Group`, numeric → `Sum`.**
   This makes the 80% totals case a single configureNode call
   (keys were strings in the owner flow; the recipe still sets every column
   explicitly, including numeric keys like `Jahr` → `Group`). Alternative
   (numeric → `Ignore`) rejected: silent all-Ignore output is the failure
   mode we are removing elsewhere.

6. **Missing keys / no Group configured → loud empty output** (no rows),
   matching `addcols` "Nothing selected" precedent; no silent pass-through.

7. **Class wiring follows the established checklist**: `src/classes/
   AggValues.ts` (template GrpItems), one case in `NodeFactory`, one
   INPUT_PORTS line in `WorkFlow.vue getCatalog`, one entry in
   `nodeTypes.json` (group `processing`, `expert: true` — the palette hides
   advanced nodes unless expert mode is on, same treatment as `selrows` and
   the geo processing classes; the agent's getCatalog stays unfiltered),
   thumb `AggregateColumns.png`), fixture lines in the two agent session
   tests plus an `aggvalues` round-trip case in `designRoundTrip.test.ts`
   (schema-dependent options must survive import like grpitems).

8. **Catalog text surgery (en + de)**: `grpitems` → "single-column distinct
   value list for SelectRows port B — NOT an aggregation (no sums)";
   `addcols` → "row-aligned two-input per-column combiner (Ignore/Only-A/
   Only-B/Append, numeric Add/Sub/Mul/Div); row counts must match exactly;
   cannot create constant/literal columns". These are the SQL-style,
   limit-stating texts the plans couldn't misread.

9. **Recipe `multi-file-union-totals`** (en base, de override): per-file
   loadcsv (reuse existing loaders, real columns via getPreview) → addrows
   chain → aggvalues with explicit roles (fill strategy left on its `0`
   default; note names Backfill/Forwardfill for sparse columns) → tableplot
   → getPreview cross-check.
   Notes keep the addcols Add-chain workaround alive with its hard
   precondition (identical row counts AND identical key order; different
   order fails silently) and pin `aggvalues` as the robust keyed path.

## Risks / Trade-offs

- [Group keys joined with a separator could collide on pathological data]
  → use `"\u0001"` (record separator) between values and document it; fine at
  teaching scale.
- [Numeric key columns default to `Sum` (e.g. `Jahr`) if never configured]
  → specs make "schema-driven defaults" explicit; recipe sets every column;
  loud empty output only for the no-Group-at-all case.
- [`fillna: 0` shifts Mean/Median when values are genuinely missing] → that
  is the teachable trade-off the owner chose strategies for; recipe notes
  name Backfill/Forwardfill as the alternatives.
- [Small models may still reach for `grpitems` when asked to "group"] →
  corrected info text says NOT aggregation in black on white; total recipe
  auto-surfaces via the recipe hint on trigger nodes.
- [Memory: whole column values materialised] → node-local helpers already do
  this everywhere; teaching-scale data accepted.

## Migration Plan

1. Add class + registry + catalog entry; unit tests first green.
2. Catalog text fixes + recipe files (en/de) + agent test/fixture updates.
3. `npm run typecheck && npm test`; manual smoke: 4-file Altersstruktur flow
   → aggvalues → tableplot.
4. Rollback: revert the commit — the node is additive; imports of old
   designs are unaffected (no new persistent format, config restore uses the
   existing `restoreCurrents` contract).

## Open Questions

None.
