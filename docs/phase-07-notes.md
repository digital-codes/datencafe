# Phase 07 — design exchange (notes and hand-over)

Split-07 change `split-07-design-exchange` applied on the datencafe fork
(2026-12-11). Implements the design-document overhaul: format 0.8, schema
validation, dependency-ordered import and choice preservation.

## Owner decisions recorded (proposal owed)

- **Version break `0.7 → 0.8` with one-shot migration** (decided here, as
  the phase-04 hand-over expected): import accepts `0.7` and `0.8`; 0.7
  documents are converted in memory (`migrateV07toV08` in
  `src/services/designDoc.ts`) and never written back as 0.7; exports stamp
  0.8 only. Continuing `0.7` with optional fields was rejected — two live
  shapes forever.
- **Sealed-state pattern (phase 05) does not touch story metadata**: the
  `story` section stays a plain object carried verbatim.

## What landed

- `src/services/designDoc.ts` (new, pure): 0.8 document types,
  `validateDesign` (per-section errors/warnings), `migrateV07toV08`,
  `topoOrder` (stable Kahn, cycle-safe), `buildFlowSection` /
  `buildDesignDoc` (deterministic export: natural id sort, 0.1 position
  rounding).
- `src/services/GlobalDefs.ts`: `Version = "0.8"`.
- `src/components/WorkFlow.vue`: `initFlow` validates **before any workspace
  mutation** (refusals leave the current workspace unchanged), migrates
  0.7, then instantiates in **topological order** with config **and specs**
  restore; the `DelayTimer(1000)` race is gone (per-node awaits + topo
  order + small per-root settle delays). `generateFlowUrl` exports the 0.8
  flow shape (visuals from class defs; port occupancy derived from edges on
  import). Edge `toPort`s are checked against `instance.ports` during the
  node loop (`nodeTypes.json` carries no port data, so the definitive check
  runs at instantiation).
- `src/classes/DcNode.ts`: `json()` now serialises `specs`;
  `restoreCurrents` gained the free-form (non-select) rule — rename targets
  restore onto still-existing columns.
- Schema-dependent classes `joindata`, `renamecols`, `grpitems`, `addcols`, `aggvalues`:
  capture stored options before the specs-driven rebuild, merge survivors
  back via `restoreCurrents`, and **defer instead of clearing** when inputs
  are missing. **Behaviour change** (deliberate, spec-driven):
  - missing inputs no longer wipe `config.options` (previously cleared) —
    saved choices survive until inputs arrive;
  - after a rebuild WITH restored saved selections, the node re-runs once
    so the restored choices actually produce output — without this, a
    legacy/spec-less import would rebuild options, then cancel and never
    compute the pipeline (that was the visible 0.7 import defect).
  - transient inconsistent states (e.g. addcols row-count mismatch) also
    defer instead of clearing.
  No existing test asserted the old wipe behaviour, so no test rewrites
  were forced; the new behaviour is pinned by `tests/designRoundTrip.test.ts`.
- Docs: `docs/design-json.md` (format reference) + README section;
  `src/services/pipelineGraph.ts` keeps `nodeVisuals`/`centrePlacement`/
  `portsMap`/`edgeTypeString` (canvas helpers) and the legacy reader as the
  migration source; the legacy `readFlow`/`writeFlow` export path is no
  longer used at runtime (its tests remain as documentation of the 0.7
  vocabulary).

## Migration order (as shipped)

1. `designDoc.ts` module + tests, no behaviour change.
2. `WorkFlow.vue` switch (validation, migration, topo-ordered init,
   export) + `GlobalDefs` version bump.
3. `DcNode` specs restore + the (now five) schema-dependent classes.
4. Documentation + full-suite verification.

## Third-party dependencies

**None added, none removed** (constraint: coarser phases own dependency
cuts). This phase removed only the *runtime use* of the legacy
cytoscape-vocabulary export path inside datencafe's own code; the installed
third-party set is unchanged from phase 05 (cytoscape/danfojs/tfjs removals
happened in phases 02/04 or are deferred to 06).

## Verification

- `npm run typecheck` (vue-tsc, strict) — clean.
- `npm test` — 15 files, 127 tests, all green
  (`tests/designDoc.test.ts` 26, `tests/designRoundTrip.test.ts` 3 added).
- Headless round trip exercised end-to-end in the unit suite: spec-less
  shuffled-order import keeps join keys (`outer`/`month=First`), rename
  (`sales→revenue`) and grouping (`revenue`) and computes the pipeline;
  0.8 export→import reproduces node configs/sigs/specs, graph edges and
  story byte-for-byte and re-computes without any schema rebuild;
  lightweight import defers without clearing; realtime never auto-connects.

## Hand-over for later phases

- The serialised node now carries `specs` — the agent assistant (08) can
  read schemas from the document/getState without touching stores.
- `validateDesign` is the single entry point for document integrity; wire
  any future version bump (0.9+) by extending `SUPPORTED_VERSIONS` and
  adding a migration step in `designDoc.ts` — keep the "validate the
  migrated result" order.
- The (now five) schema-dependent classes share the same rebuild-or-restore
  contract; if a new schema-dependent node class is added, follow the
  pattern in `JoinData.ts` (capture before rebuild → `restoreCurrents` →
  one re-run guarded by `rerunning`).
- Port occupancy is no longer stored in documents; anything that needs it
  derives it from edges (`portsMap`).
