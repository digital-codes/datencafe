# Design

## Context

The design document is `{version, flow, nodes, data, next, story}` (see
proposal.md — Why). Current behaviour in the datencafe fork:

- `GlobalDefs.Version = "0.7"`, compared by equality in `initFlow`
  (`src/components/WorkFlow.vue`).
- `flow` is still the cytoscape-shaped `elements` array; the
  `src/services/pipelineGraph.ts` compat shim (split-04) bridges it to the
  dataPipes canvas (`readFlow`/`writeFlow`).
- `initFlow` checks only field presence, then instantiates nodes in
  **document order**, ends with a `DelayTimer(1000)` race before triggering
  updates on loaded roots.
- `restoreCurrents` (split-03) merges saved option currents on viz nodes
  only. Schema-dependent proc nodes (`joindata`, `renamecols`, `grpitems`,
  `addcols`) **rebuild** `config.options` from their inputs on the first
  `updated()` (`specsChanged`), silently replacing saved selections with
  defaults, and wipe `config.options = []` when inputs are missing.
- Serialised nodes (`DcNode.json()`) carry `id/name/classname/config/sigs`
  but not `specs`.

Constraints from the project context: static-site-capable, minimal pinned
dependencies, companion libraries preferred; tests run headless with vitest
in jsdom (real classes instantiated directly, Pinia set up before import —
see `tests/realtimeRestore.test.ts`).

## Goals / Non-Goals

**Goals:**
- Design document version **0.8** with the dataPipes-native graph section;
  one-shot migration of 0.7 documents at import; refusal for unknown
  versions with a migration hint.
- Schema validation with actionable **per-section** errors, applied before
  anything mutates the workspace.
- **Dependency-ordered** node (re)initialisation from the graph
  (topological), document order becomes irrelevant; realtime keeps the
  split-05 no-autoconnect guard.
- **Choice preservation**: specs carried in serialised nodes and restored on
  load; `restoreCurrents` generalised to all schema-dependent nodes; missing
  inputs defer instead of clearing saved configuration.
- Lossless round trip: deterministic export; export→import equivalence
  covered by unit and integration tests.

**Non-Goals:**
- Any visual/canvas behaviour change, story-metadata format change, or
  `data` section ownership change (dataset-io keeps it; the split-05 export
  requirement is unaffected).
- No new or removed npm dependencies (third-party removal is phase 06's
  scope; this phase removes only the runtime use of the legacy
  `readFlow`/`writeFlow` export path).
- Agent assistant (08), ML lab (06), mobile items.

## Decisions

### D1 — Version bump 0.8 with one-shot migration (owner decision)
`GlobalDefs.Version` becomes `"0.8"`. Import accepts `"0.7"` and `"0.8"`;
0.7 documents are migrated **in memory** to the 0.8 shape before validation
of the migrated result — nothing is ever written back as 0.7. Export stamps
`0.8` only. Unknown versions are refused naming the supported versions
(`0.7 requires migration, 0.8 supported`). Older-than-0.7 documents fail the
same check.

*Alternative considered:* keep `0.7` and tolerate optional fields — rejected:
two live shapes forever, validation against "schema plus optional history"
stays ambiguous, and the phase-04 hand-over expected the break here.

### D2 — New pure serialisation module `src/services/designDoc.ts`
All document-level logic concentrates in one DOM-free, canvas-free module so
it stays unit-testable in jsdom:

- **0.8 flow shape** (the shim becomes the migration path, per proposal):
  - `flow.nodes: Array<{id, position: {x, y}, visuals: {shape, border, icon}, classname}>`
    sorted by id (natural sort), `flows` layout identical to the shim's
    deterministic rules (positions rounded to 0.1);
  - `flow.edges: Array<{id, from, to, toPort?, label?}>` sorted by id.
  - `shape` uses the dataPipes vocabulary (`rect|roundrect|octagon|circle|
    square|star`); port occupancy is **not** stored — it is derived from the
    edges on import (`portsMap`, unchanged meaning).
- **`validateDesign(design, classInfo)`** returns structured issues
  `{section, message}`: sections present (`version, flow, nodes, data, next,
  story`), version known, `flow` graph integrity (unique node ids, edges
  reference declared nodes, `toPort` declared by the node's class ports),
  node `classname` known, minimal `data` entry shape (`id, root, loaded`),
  `story` object present. `classInfo` (classname → ports) is passed in from
  `nodeTypes.json`, keeping the module framework-free.
- **`migrateV07toV08(design)`**: reads legacy `elements` (array or grouped
  form, same acceptance as the shim's `readFlow`), extracting the full node
  data (`id, position, data.type.{shp,bd,img}` → visuals, `data.typeName` →
  classname, `data.instance`, `data.ports` occupancy → edges) and edges
  (`source/target/port/type`). Runs **before** validation so 0.7 input
  travels the same validation path.
- **`topoOrder(nodes, edges)`**: stable Kahn topological sort with document
  order as tie-break; nodes absent from the graph are appended; nodes on
  cycles keep document order (the deferred-configuration mechanism, D4,
  makes cycles safe).
- **`buildFlowSection(instances, edges, thumbs)`**: deterministic export
  builder used by `generateFlowUrl` (visuals from the class mapping via
  `nodeVisuals`, thumb from `nodeTypeDefs`).

*Why not reuse the shim:* `readFlow`/`writeFlow` deliberately drop visuals
and classname and emit the legacy vocabulary; migration needs the full data
and the 0.8 document is now the primary contract. `pipelineGraph.ts` keeps
its still-used helpers (`nodeVisuals`, `centrePlacement`, `portsMap`,
`edgeTypeString`) and the legacy reader stays only as the migration source;
its tests keep documenting the legacy shape.

*Alternative considered:* validate with a JSON-Schema library — rejected:
another dependency for one document type; the hand-rolled validator produces
better per-section messages and is fully typed.

### D3 — Import flow (WorkFlow.vue)
`initFlow` becomes: validate → migrate → set story/next → build canvas graph
→ `providers.init(design.data)` → instantiate nodes in **topological order**
→ signalling. Per node, in order: `nodeFactory`, visuals/styles + port
occupancy from the imported edges, `config` **and `specs`** restore,
`configured` flag, generator auto-run check (**skipping realtime** — the
split-05 guard is untouched), `msgOn`.

The `DelayTimer(1000)` race is dropped: every instantiation step is awaited
and ordering is guaranteed by the topo sort, so the blanket wait is
redundant; the trailing root-refresh loop keeps its small per-root settle
delay (`DelayTimer(50)`).

Validation runs **before any mutation** (story stores, `nextNode`,
providers) so a refused document leaves the current workspace unchanged, as
the spec requires. A node-level failure after workspace mutation keeps the
existing `clearFlow` recovery.

*Alternative considered:* re-triggering every node's `configure()` on
import — rejected: `configure()` is index-aligned to live option lists and
idempotent configure of schema-dependent nodes is exactly the D4 problem.
The update propagation through signals stays the single import path.

### D4 — Choice preservation (DcNode + schema-dependent classes)
Three mechanisms, layered:

1. **Specs in the document.** `DcNode.json()` gains `specs` (plain
   `{port, columns, types}` records, JSON-safe); the import restores
   `instance.specs` before the first update. When restored specs match the
   live input schema, `specsChanged` is false — **no rebuild happens at
   all** and saved choices survive untouched. Options rebuilt only when the
   upstream schema genuinely differs.
2. **Restore-then-rebuild merge.** The schema-dependent classes
   (`JoinData`, `RenameCols`, `GrpItems`, `AddCols`) capture their stored
   options **before** replacing `config.options` and call
   `this.restoreCurrents(storedOptions, config.options)` after — the split-03
   pattern already proven on viz nodes. `restoreCurrents` gains a third
   rule for free-form (non-select) options: restore the stored `current`
   when the option id (the column) still exists — this is the
   rename-columns case, which neither the select-value nor the number rule
   covers.
3. **Defer instead of clear.** When inputs are missing during
   import-driven updates (e.g. lightweight export where data arrives only
   after a fetch), the classes no longer wipe `config.options = []`; they
   keep the stored options and return. The saved choices then survive until
   the inputs arrive and the (possibly rebuilt, merged) options are applied.
   Honest limits: if an upstream column the saved choice referenced no
   longer exists, the choice cannot be kept and the rebuilt default applies
   — `restoreCurrents` only restores onto still-existing options
   (documented in `docs/design-json.md`).

*Alternative considered:* a generic "deferred configure queue" inside
DcNode — rejected: it would duplicate the specs-restore effect with more
moving parts across 25+ classes; the three targeted mechanisms are local to
the four classes plus DcNode.

### D5 — Export (WorkFlow.vue `generateFlowUrl`)
The `flow` section is built by `designDoc.buildFlowSection` from the live
node list and canvas edges; `version: Version` (0.8). Per-node entries stay
in `nodes` (`DcNode.json()` — now including `specs`); data emptying for the
lightweight export is unchanged. Realtime configs are exported as stored
(loading them never auto-connects; unchanged since split-05).

### D6 — Error surfacing
Validation issues are joined into one alert grouped per section, and the
full reason list is logged to the console; version refusal states the
supported versions and that 0.7 is migrated automatically (i.e. its absence
here means the document is something else). Messages stay in code English,
consistent with the current alerts; UI-facing strings remain untranslated
technical errors as today.

## Risks / Trade-offs

- [Classes assume option identity = column name] → `restoreCurrents`
  restores only onto still-existing option ids; upstream schema changes
  legitimately drop stale choices (documented).
- [Cyclic graphs cannot be fully topologically ordered] → Kahn falls back
  to document order for the cycle; specs-restore + deferred configuration
  keep the choices consistent even then.
- [Stored `visuals`/`icon` may go stale relative to class defs] → on import
  a stored node's visuals are applied when renderable, with the class-def
  derivation (`nodeVisuals` + `thumb`) as fallback when the classname is
  unknown; round-tripping is exact because export always derives from defs.
- [Hand-written or foreign 0.8 documents] → validation reports the first
  offending section with actionable messages; import refuses.
- [0.8 exports are unreadable by pre-phase software] → accepted and
  documented; the one-shot migration covers the other direction.
- [Wiping-behaviour change touches existing tests] → the missing-input
  deferral changes what some tests may assert; the suite is run after the
  class edits and affected assertions are updated deliberately, not
  silently (each change noted in the phase notes).

## Migration Plan

1. Land the pure module + tests (`designDoc.ts`) with no behaviour change.
2. Switch `WorkFlow.vue` import/export to it (version bump, validation,
   topo-ordered init, specs restore) and extend `DcNode` + the four
   schema-dependent classes.
3. Update `docs/design-json.md`, README pointer and phase notes; run the
   full vitest suite + typecheck.

Rollback is a git revert; no server or data migration exists (the document
migration is in-app and non-destructive). No third-party dependency is
added or removed (per project constraint; legacy `xlsx`/cytoscape removals
happened in earlier phases).

## Open Questions

None — the version-break policy decision owed by phase 04 (proposal:
"Owner decisions this phase owes") is settled above in D1, and the
sealed-state decision from phase 05 does not affect story metadata (it
stays a plain object carried verbatim).
