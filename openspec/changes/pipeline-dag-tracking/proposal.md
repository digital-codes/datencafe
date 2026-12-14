# Proposal

## Why

Two visible defects share one root cause: node "activation" visuals and data
propagation are point-to-point hacks. The `tmp/activated.png` screenshot shows
processing and output nodes stuck in the transient star shape ("permanently
activated") while generator nodes correctly return to normal — caused by
overlapping 1s star-pulse timers racing over each other's shape restore
(PipelineCanvas `animateNode`). Deeper, downstream updates are driven per
node/class from point-to-point signals (`UPD-<id>`): chains stall silently
when an intermediate node waits for configuration, and there is no notion of
"which edges carry valid data", so learners can't see why a branch shows
nothing (the red edge in the screenshot is the only hint today).

## What Changes

- **DAG invariant for pipelines** — each connected network must stay a
  directed-acyclic-graph: creating an edge that would close a cycle (manually,
  via agent tool, or via journal undo) is refused with a clear message.
- **DAG-tracked state instead of pulse timers** — a tracker derives per-node
  state by traversing the graph from source nodes: `computing` (star, strictly
  transient), `valid` (data at its ports), `stale` (upstream changed, update
  pending), `needs-config` (upstream data changed but the node requires a
  configuration pass, e.g. renames keyed on columns). The star shape stops
  being a timer hack and can no longer stick.
- **Whole-branch updates on change** — structural changes (edge add/remove),
  configuration changes and data changes mark the affected downstream
  subgraph and drive updates along the DAG repeatedly, so subsequent branches
  update too (chains no longer stall when an intermediate node is already
  configured; nodes that legitimately need a configuration pass get flagged
  instead of silently doing nothing).
- **Edge validity styling** — edges whose source port currently has no valid
  data render dotted (preview shows nothing); they render solid again once
  valid data flows.
- Existing per-class `UPD-*` signals stay as the compute trigger inside the
  tracker-following flow; nothing in the 0.8 design document format changes
  (state is derived, not persisted).

Out of scope: parallel/concurrent execution scheduling (updates stay
sequential/awaited), portable persistence of state in design files, cycle
*support* (loops stay unsupported — the DAG invariant refuses them at edit
time), agent-pane behaviour, and changing node compute logic itself.

## Capabilities

### New Capabilities
- `pipeline-dag`: the directed-acyclic validity model of a pipeline — per-node
  state machine (computing/valid/stale/needs-config), downstream propagation
  after structural/config/data changes, transient activation visuals and
  edge-validity styling.

### Modified Capabilities
- `node-graph-editor`: the interactive edge creation requirement gains
  acyclicity rejection (and its message) as part of connection validation.

## Impact

- `src/components/PipelineCanvas.vue` — `animateNode` replaced by an explicit
  state setter with pulse counting (star strictly transient); dotted edge
  style support via `modifyEdgeStyle`.
- `datapipes` (owner package, pinned `~0.2.1`): needs an edge line-style
  field (e.g. `lineStyle: "solid" | "dotted"` + optional per-edge color) in
  `EdgeConfig` rendering — the only external dependency bump in this change.
- New `src/services/pipelineDag.ts` tracker: DAG build/cycle check, state
  store, propagation engine; wired in `WorkFlow.vue` (connect/disconnect,
  config, update-in, story import).
- Node classes untouched: they keep emitting `NODEANIMATE`/`UPD-*`; the
  tracker consumes them and derives states (classes without UPD plumbing —
  silent stallers — get fixed behaviour for free).
- Validation on import (`designDoc.ts`): documents containing cycles are
  refused with a validation error (topo-order already exists); risk assessed
  as low because existing demo stories are all acyclic.
- Tests: tracker unit tests (DAG build, cycle refusal, propagation across
  branches, needs-config pausing), canvas visuals, and one flow-level test
  that a multi-hop chain with a configured intermediate updates from a single
  source change.
