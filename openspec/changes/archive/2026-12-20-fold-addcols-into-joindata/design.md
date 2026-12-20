# Design

## Context

`addcols` (AddCols.ts) is a positional combiner: it requires
`dfA.count() === dfB.count()`, rebuilds a per-column picker (shared
columns: Ignore / Only-A / Only-B / Append; one-sided columns `col_A` /
`col_B`: Ignore / Append) and emits the picked series row-by-row.
`joindata` (JoinData.ts) is a keyed merge (`dfd.merge` with First/Second
key roles, inner/left/outer). Both share ~120 lines of scaffolding
(signal guards, deferred config rebuild, `restoreCurrents`, import
re-run). The concept folds (owner decision, no import compatibility for
old designs): one combine node, two methods. See proposal.md — Why.

## Goals / Non-Goals

**Goals:**
- One combine node (`joindata`) with `method: keys | index`, `keys`
  unchanged by default.
- Index mode reproduces today's addcols behaviour exactly (picker
  semantics, dedupe suffixes, silent deferral on row mismatch).
- Catalog/digest/palette texts describe both modes with their limits.
- Repo example stories migrated; teaching updated.

**Non-Goals:**
- No import compatibility for `addcols` designs (owner decision) — no
  classname alias, no config translation at import time.
- No new visible failure channel: a row-count mismatch keeps deferring
  quietly (parity; introducing error surfacing would be a separate node-
  graph feature).
- No changes to dfops, addrows, aggregation nodes, PHP or deployment.
- No node-graph-editor structural changes (ports/edges stay `[A,B]`, `d`).

## Decisions

1. **`method` is the first serialized option, default `keys`.** Existing
   `joindata` designs store options without a method entry; the rebuild
   treats a missing/unset method as `keys`, so keyed designs keep
   behaving identically without touching their stored selections.
   Alternative (separate node id) rejected: that keeps the two-node
   redundancy the change exists to remove.
2. **Index mode engine = helper-key merge, not a raw zip.** Both frames
   get an internal `0..n-1` row-position key column (collision-safe
   name), are merged with `how: "inner"` on it, and the helper column is
   dropped before the picker applies. Rationale: one merge code path for
   both methods, and the semantics stay exactly "join on the implicit
   index". Raw positional zip stays the fallback implementation only if
   the merge introduces column-order surprises — verified by parity
   tests against today's addcols outputs (same inputs → same rows and
   column order).
3. **Method switch resets per-column roles.** Rebuilding after a method
   flip creates fresh options (currents default `Ignore`); currents from
   the other method are not carried over (First/Second and the picker
   roles are not interconvertible). `restoreCurrents` keeps matching
   stored selections only within the same method shape.
4. **Config shapes stay serialized-friendly.** `keys` layout:
   `[method, mode, …column roles]` (as today plus the method entry);
   `index` layout: `[method, …column pickers]` (AddCols layout plus the
   method entry). Stories and design docs store the full option arrays,
   so the migration in this change writes these shapes explicitly.
5. **Catalog/digest single source.** `src/assets/nodes/nodeTypes.json`
   carries the rewritten `function`/en/de texts for joindata and loses
   the addcols entry; designOps digest, NodeSel palette and designDoc
   validation read from it, so no separate UI text edits are needed.
   The palette label stays "Join Data" / "Daten zusammenführen".
6. **Story migration is scripted and verified, not hand-edited.** A one
   shot transform per story replaces `classname: "addcols"` with the
   new joindata option shape (`method=index`, legacy Add/Sub/Mul/Div
   currents → `Ignore`, Only-A/Only-B/Append preserved). Story 1 carries
   arithmetic currents (`Add`/`Sub`) whose computed outputs change under
   the merge-only picker — the affected expected outputs are re-derived
   from the graph (dfops is the successor for element-wise arithmetic)
   instead of silently relabelled.

## Risks / Trade-offs

- [Old designs in the wild break on import] → catalog validation fails
  fast with the unknown-class indication; owner accepted no shim. The
  repo's example stories are migrated in this change.
- [Merge-based index combine could reorder columns vs. the old picker
  output] → parity test asserts identical columns/rows to recorded addcols
  outputs before AddCols.ts is deleted.
- [Silent deferral can hide a misaligned join for newcomers] → the
  recipes explicitly state "identical row counts AND identical key
  order" for index mode; a visible-failure channel stays out of scope.
- [Catalog digest length] → removing a node shrinks the digest; the
  rewritten function text must stay bounded (fit one tool result,
  existing scenario).

## Migration Plan

Topic branch `fold-addcols-join` (this proposal). Apply order: node +
catalog (1), engine tests (2), stories (3), teaching (4), docs (5),
suite-wide verification (6). Rollback: revert the merge commit — no data
or deployment migrations involved (client-only feature).

## Open Questions

- None.
