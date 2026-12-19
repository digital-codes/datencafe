# Pipeline DAG: validity tracking

How datencafe decides **which data in the pipeline is valid where and when** —
the per-node states, the canvas visuals they drive, and the guarantees the
system gives after structural, configuration or data changes.

Introduced by the OpenSpec change `pipeline-dag-tracking` (archived
2026-12-14); the behavior contract lives in
`openspec/specs/pipeline-dag/spec.md` (visuals and connect-time acyclicity
also in `openspec/specs/node-graph-editor/spec.md`).

## The model

A connected set of pipeline nodes is a **directed-acyclic graph**: source
nodes (loaders, generators) produce data; dependent nodes (processing,
output) consume it. Cycles are refused by design — they would make
propagation non-deterministic:

- creating an edge that closes a cycle is **refused at connect time** for
  every creator path (manual drag, agent tool, journal undo/re-add) —
  `wireEdge` in `src/components/WorkFlow.vue` is the single choke point;
- **importing** a design document whose `flow.edges` contain a cycle is
  **refused with the offending path** (`validateDesign`,
  `src/services/designDoc.ts`, section `flow`).

## Node states

Derived per node by the tracker (`src/services/pipelineDag.ts`) in
topological order, purely as a function of the graph plus runtime facts:

| State | Meaning | Canvas visual |
|---|---|---|
| `valid` | ports carry data fresh for the current upstream state/configuration | normal shape, solid edges |
| `stale` | an upstream change has not been propagated into the node yet | normal shape, incoming edges dotted |
| `needs-config` | inputs are ready but the node waits for a configuration pass — the historic "chain stalls silently" point, now visible | incoming edges dotted |
| `computing` | the node is producing output right now | star, strictly transient |

The rules in order of precedence:

1. **Cycle members** (defensive, cycles are refused anyway): `stale`, or
   `needs-config` without data.
2. **Pulse count open** → `computing`. The star is *pulse-counted*: every
   compute fires a pulse; the class shape is captured once per pulse batch
   and restored exactly when the last open pulse ends — overlapping pulses
   can no longer race each other's restore (this was the "permanently
   activated" defect: a `setTimeout` restore reading the already-starred
   shape as `oldShape`).
3. **Sources** (no incoming edges): `valid` when the data store holds their
   output, `stale` if configured but unproduced, otherwise `needs-config`.
4. **Unconfigured with ready inputs** → `needs-config`.
5. **Fresh** (has data and its consumed input versions match the inputs'
   current versions) → `valid`.
6. Everything else → `stale`.

Edge styling follows the source side: an edge renders **dotted** while its
source node is not `valid` (never produced data, stale or paused for
configuration), and solid once valid data flows. Per-edge line styling needs
`dataPipes` >= 0.2.2 (`EdgeConfig.lineStyle` / `lineColor`).

## Parallel same-pair edges

When one source is wired to **two input ports of the same destination**
(e.g. a `gpmerge` node's ports A and B), both edges share the same
directed node pair. Since `dataPipes` >= 0.3.0 the canvas fans such edges
out automatically as separated quadratic curves — symmetrically around the
straight chord, ordered by natural edge id, so the fan-out is stable
across renders and reloads. Labels and arrowheads follow each curve, and
the pointer hit-test uses the same geometry, so every parallel edge stays
individually visible and selectable. Edges between different node pairs
keep the straight rendering pixel-identically. The library's shared
edge-geometry helper (`edgeGeometry.ts`) drives rendering, label/arrow
placement and hit-testing from one source of truth; serialization
(identity, ports, labels) is unchanged.

## Propagation

The node classes themselves own the recomputation net: after every compute a
class emits `UPD-<own-id>` and its wired listeners (`msgOn`) recompute in
chain — the tracker does **not** emit anything. `evaluate()` is purely a
state derivation; emission belongs to the classes.

An earlier design issued "rescue kicks" (`UPD-<upstream>`) for configured
nodes lagging behind their inputs. That caused a **recompute livelock** on
multi-hop chains — each kick-produced compute bumped an upstream version,
re-arming the next kick, burning CPU in a storm of thousands of repeated
`UPD-*` recomputes within seconds (live report on "Demo: Einfache Kombination
mehrerer Datenquellen"). The rescue was removed: the per-class signal net
already forwards reliably, and pure state derivation converges.

Practical guarantees today:

- **Source change** → the class cascade downstream recomputes each hop once
  (classes emit their own `UPD-<id>` after computing).
- **Configured intermediate** chains keep flowing; nodes that wait for a
  configuration pass flag `needs-config` (dotted incoming edge) until the
  user configures them — no silent stalls, no invisible dead branches.
- **Structural changes** (edge/node add/remove) re-derive all states; the
  nodes fed by a removed edge show the pause instead of stale data.
- **Import settle** (`initFlow` → `dag.resetAll()`): sources with data are
  `valid`, everything downstream starts `stale` and the class cascades take
  it from there. State is **never persisted** — design documents (0.8) stay
  purely structural and the tracker re-derives on load.

## Integration points

| Piece | Role |
|---|---|
| `src/services/pipelineDag.ts` | tracker: DAG build, cycle detection (`findCyclePath` returns the offending path), state derivation, `edgeWouldCycle` for the connect check |
| `WorkFlow.vue` | env adapters (edges / `configured` / `hasData`), hooks: `NODEANIMATE` → pulse, config dialogs → `configChanged`, wire/remove edge+node → `edgesChanged`/`forget`, import/clear → `resetAll`; paints edge styles via `applyEdgeStyles` |
| `PipelineCanvas.vue` | `beginPulse` (counted star), `setEdgeStyle` → dataPipes `modifyEdgeStyle` |
| `dataPipes` >= 0.2.2 | per-edge `lineStyle`/`lineColor` rendering (tag `v0.2.2`; the interim app-side render shim was removed with the pin bump) |

Chart classes (`BarPlot`/`LinePlot`/`ScatterPlot`/`HistoPlot`) additionally
bail out of draws on **empty frames** (`cols.length === 0`) — during import
churn an unguarded `cols[cols.length - 1]` produced `Column "undefined"` dflib
errors.

## Testing

- `tests/pipelineDag.test.ts` — tracker unit tests on plain fixtures: state
  derivation rules, needs-config pause, lagging-node staleness, cycle
  detection (`findCyclePath`, `edgeWouldCycle`), structural edits/forgets.
- `tests/designDoc.test.ts` — cyclic documents refused with the offending
  path.
- `tests/pipelineCanvas.test.ts` — pulse/safety of canvas helpers.
- Live regression reference: "Demo: Einfache Kombination mehrerer Datenquellen"
  (18 nodes, multi-hop addcols→join→rename chains) must settle — console
  counters freeze after import, zero repeated recomputes, zero page errors.
