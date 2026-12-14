# Design documents (format 0.8)

A datencafe **design document** is one JSON file holding the complete state
of the workbench: the flow graph, all node configurations, the store data
and the story metadata. It is written by "Download flow" and restored by
"Load flow" (`src/components/WorkFlow.vue` → `initFlow` /
`generateFlowUrl`); every schema rule lives in the pure module
`src/services/designDoc.ts`.

This describes format **0.8** (modernization phase 07). Older **0.7**
documents are migrated automatically on import — one-shot, in memory, never
written back as 0.7.

## Document structure

```json
{
  "version": "0.8",
  "flow":   { "nodes": [...], "edges": [...] },
  "nodes":  [ ...one record per node instance... ],
  "data":   [ ...one entry per PubStore item... ],
  "next":   8,
  "story":  { "title": "...", "author": "...", "...": "..." }
}
```

| Section  | Content |
|----------|---------|
| `version` | `"0.8"` — the format contract (see migration) |
| `flow` | the graph as drawn on the canvas |
| `nodes` | per node: `id`, `name`, `classname`, `config` (options with their `current` values), `sigs` (listening signal/port pairs) and `specs` (the input schema the node last ran against: `port, columns, types`) |
| `data` | store entries: `id`, `data` (a dataframe as JSON rows or `{}` when not loaded), `root`, `loaded`, `meta` |
| `next` | the node-id counter used when placing new nodes |
| `story` | the narrative metadata, carried verbatim |

### The `flow` section (0.8)

The graph uses the dataPipes-native vocabulary directly (not the old
cytoscape `elements` shape):

```json
{
  "nodes": [
    {
      "id":        "join1",
      "position":  { "x": 120.5, "y": 64.0 },
      "visuals":   { "shape": "roundrect", "border": "#000", "icon": "/img/widgets/Join.png" },
      "classname": "joindata"
    }
  ],
  "edges": [
    { "id": "e1", "from": "srcA", "to": "join1", "toPort": "A", "label": "e1-A" }
  ]
}
```

- `shape` is one of the dataPipes shapes: `rect`, `roundrect`, `octagon`,
  `circle`, `square`, `star` (in 0.7 documents they were the cytoscape
  equivalents — migration maps them).
- Port occupancy is **not** stored; it is derived from the edges on import
  (`edges[].toPort` supplies the input port the edge plugs into).
- `visuals` is documentation-grade: on import a stored shape/border/icon is
  applied, but styles for known classes are re-derived from the class defs
  (`nodeVisuals` + thumbnails) in the per-node loop.

### Deterministic ordering

Exports are reproducible: flow nodes are sorted by `id` (natural sort,
e.g. `load2` before `load10`), edges likewise, and positions are rounded to
0.1. Re-exporting an unchanged design yields a byte-identical file — the
same guarantee the 0.7 writer already gave; 0.7 migration applies the same
position rounding.

## Import: validation, migration, ordering

`initFlow` processes a document in this order:

1. **Migration** — a `version: "0.7"` document is converted in memory to
   the 0.8 shape (`migrateV07toV08`): the cytoscape `elements` (flat or
   grouped form) become flow nodes/edges, `data.type.{shp,bd,img}` become
   `visuals`, `data.typeName` becomes `classname`; missing classnames fall
   back to the document's `nodes` section. Any other version outside
   `{"0.8", "0.7"}` is **refused** naming the supported versions.
2. **Validation** — `validateDesign` checks every section and reports
   structured issues `{section, severity, message}`:
   - errors (import refused): missing sections (`version, flow, nodes,
     data, next, story`), unknown version, duplicate flow node/edge ids,
     edges referencing undeclared nodes, unknown `classname` (flow or
     nodes), malformed records, **cycles** (a cyclic flow is refused with
     the offending path — pipelines are directed-acyclic graphs, see the
     `pipeline-dag` capability; the tracker in
     `src/services/pipelineDag.ts` derives per-node validity states and
     feeds the canvas star/dotted-edge visuals);
   - warnings (accepted, logged): missing `visuals`/position, edge without
     a target port, missing `sigs`.
   Edge `toPort`s are checked against the node class's declared ports —
   from `nodeTypes.json` during validation where known, and against the
   instantiated instance's `ports` during the node loop (the JSON holds no
   port data).
   Validation runs **before any workspace mutation**: a refused document
   leaves the current design unchanged.
3. **Graph + store** — the canvas graph is built and `providers.init`
   loads the `data` section.
4. **Dependency-ordered instantiation** — nodes are (re)initialised in
   topological order of the graph (`topoOrder`: Kahn's algorithm, document
   order as tie-break; cycles keep document order). Join/rename/group
   nodes therefore always see their inputs' schemas before their saved
   selections are applied, whatever order the document lists them in; the
   old `DelayTimer(1000)` race is gone (every step is awaited).
   Realtime nodes keep the phase-05 guard: their stored config is restored
   but never auto-connects.

## Choice preservation on import

Saved selections survive the import in three layers (see
`src/classes/DcNode.ts` → `restoreCurrents` and the five
schema-dependent classes):

1. **Specs restore** — because node records carry the `specs` the node last
   ran against, a first update finds the input schema unchanged and does
   not rebuild its options at all: saved `current` values survive as-is
   (this is the normal path for 0.8 exports).
2. **Rebuild + merge** — when the upstream schema genuinely changed (or a
   legacy document supplies no specs), the schema-dependent classes
   (`joindata`, `renamecols`, `grpitems`, `addcols`, `aggvalues`) capture
   their stored options *before* rebuilding from the inputs and merge
   survivors back:
   - select options: stored `current` kept when still in the value list
     (e.g. join keys, group-by column, chart axis);
   - number options: kept when within range;
   - free-form options (e.g. rename targets): kept when the option
     (column) still exists — an EMPTY target (a drop) survives too
     (RenameCols re-applies stored empty currents after the generic
     merge, owner report 2026-12-14).
   After such a rebuild the node re-runs once so the restored selections
   actually produce output — without this, a legacy import would rebuild
   and then silently never compute.
3. **Defer, never clear** — when inputs are missing (e.g. a lightweight
   export where data only arrives after a fetch), the classes keep the
   stored options and wait for the inputs instead of resetting them to
   defaults.

**Honest limit:** a saved choice can only be kept while the underlying
option exists. If an upstream change removed the column a join key,
rename or grouping referred to, that option falls back to its default —
restoring a choice for a column that no longer exists would corrupt the
data flow.

## Round-trip guarantee

Export → import of the same document reproduces an equivalent design:
same nodes, edges, configs, sigs and specs per node, story metadata
unchanged, and — when exported with full data — the same stored data. This
is covered by the unit suite:

- `tests/designDoc.test.ts` — document contract: validation, 0.7
  migration, topological order, deterministic export;
- `tests/designRoundTrip.test.ts` — end-to-end: legacy import in shuffled
  order keeps join/rename/group choices and computes, export→import
  equivalence, lightweight import defers without clearing, realtime
  never auto-connects.

## Removed in 0.8

- `flow.*.data.type` / `data.instance` / `data.ports` per flow element
  (cytoscape vocabulary): replaced by `classname` + `visuals`; occupancy
  derived from edges.
- Field-presence-only import checks and the `DelayTimer(1000)` race:
  replaced by schema validation and dependency-ordered (awaited)
  initialisation.
- No runtime use of the legacy `readFlow`/`writeFlow` export path remains
  (`src/services/pipelineGraph.ts` keeps the shape mapping helpers and the
  legacy reader as the 0.7 migration source).

## Node catalog typing (dataframe / featureset)

`nodeTypes.json` entries may declare the data types an edge carries
(change `geo-bridge-nodes`): a node class produces exactly one output type —
`"out": "dataframe"` (the default) or `"out": "featureset"` — so the type of
an edge is fully determined by its source node's class. Typed consumers add
an `"in"` map of port kinds (`"in": { "A": "featureset", "B": "dataframe" }`,
e.g. `gpmerge`). WorkFlow attaches these to the canvas as
`NodeConfig.outputKind` / `NodePort.kind`, which makes the dataPipes
kind-mismatch connect check a live sieve; mixed-type consumers additionally
re-verify structurally at compute time (e.g. `gpmerge` refuses two feature
collections or two dataframes without publishing). The geo bridge nodes
live in `src/classes/GeoCreate.ts` / `GpCopy.ts` / `GpMerge.ts` with the
shared CRS helpers in `src/services/geoCrs.ts`.

## Shipped story assets

The story/design JSONs under `public/assets/stories/` are stored in the
current 0.8 format (upgraded in batch 2026-12-14 from their legacy 0.3/0.5/0.6
state with `tool/upgradeStories.py`, which mirrors `migrateV07toV08` offline).
Option definitions are kept verbatim with one normalization: selectors whose
legacy `value` was overwritten with the saved scalar get `current` = that
scalar plus a single-entry list — the config dialogs render from the stored
records (labels, select lists, min/max stay intact), and value/number inputs
keep their live setting in `value` (the generator auto-start check reads it).
`tests/storyAssets.test.ts` validates every file in that tree against
`validateDesign` AND asserts complete option records (id, label, select
lists), so "Start story" links in the stories index cannot drift back to
unimportable documents or unlabeled config dialogs.
