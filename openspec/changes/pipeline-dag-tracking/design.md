# Design

## Context

- **Stuck stars**: `PipelineCanvas.animateNode(id, 1000)` (PipelineCanvas.vue:196)
  saves `node.shape`, sets `star`, and restores after a `setTimeout`. It is
  driven by per-class `NODEANIMATE` pulses (each successful compute, AddCols
  fires several per reconfigure/re-run). Overlapping pulses race the restore:
  the nested call captures the already-starred shape as `oldShape` and the
  star sticks. Generators pulse once per tick and look fine — matching the
  owner's observation.
- **Propagation**: nodes emit `UPD-<targetId>` point-to-point
  (`Signals.UPDPREFIX`, per-node `sigs`, registered in `msgOn`). A node class
  that needs a configuration pass before it can compute (e.g. charts stay
  empty until configured) never emits its UPD → everything behind it stalls
  with no visual indication. The red edge in the screenshot is a
  data-kind/mismatch hint, not a validity indicator.
- **Graph library**: in-house `datapipes` (owner repo, pinned
  `github:digital-codes/dataPipes#semver:~0.2.1`). `EdgeConfig` carries no
  style fields; `modifyEdgeStyle(id, Partial<EdgeConfig>)` exists but only
  affects label/toPort/selected. `modifyNodeStyle(shape: "star")` exists.
- **Cycles today**: `designDoc.ts` has `topoOrder` (cycle members keep
  document order — tolerated) and connect checks are kind/port/occupancy
  only; the editor happily connects a loop.
- 0.8 story assets are all acyclic (validated in `tests/storyAssets.test.ts`
  via `validateDesign`; no persistence of state anywhere).

## Goals / Non-Goals

**Goals:** DAG invariant at the editor boundary; derived per-node state
(computing/valid/stale/needs-config); whole-downstream propagation incl.
branches; dotted edges for invalid data; star strictly transient.

**Non-Goals:** concurrency scheduling, persisting state into design files,
supporting cycles, changing the design-doc format (v0.8 stays), changing
compute implementations, agent pane.

## Decisions

1. **Tracker service `src/services/pipelineDag.ts`** owns the model.
   Inputs: current `flowEdges` + node classes + node instances; events:
   connect/disconnect, config-change, data-in (consumes the existing
   `NODEANIMATE` + per-class chatter as triggers, plus direct calls from
   WorkFlow on connect/disconnect/configure). Outputs: `nodeState(id)`,
   edge validity, and imperative update scheduling. A service (not canvas
   logic) keeps it testable with plain graphs.
2. **State machine, not timers.** Canvas gets
   `setNodeState(id,computing|settled)` semantics: `animateNode` becomes a
   counting wrapper — N nested pulses increment a counter, the star leaves
   only when the counter hits zero, restore uses the class shape stored once
   per pulse-batch (no per-pulse setTimeout race).
3. **Propagation in topological order per affected subgraph.** On a change at
   node X: compute reachable downstream set (BFS over edges), re-evaluate in
   topo order; a node re-runs when it can (configured & inputs fresh) and
   marks `needs-config` when the class says it waits for configuration
   (existing per-class `configured` flag + empty-options heuristics already
   distinguish this; no per-class changes planned). Updates after structural
   changes reuse the same path (edge removed → downstream re-evaluation, the
   removed feed becomes invalid).
4. **Cycles refused at connect time, app-side.** Keep the dataPipes connect
   checks as-is; WorkFlow's connect handler runs a reachability test
   (target → source) before `addEdge`; agent tools and journal re-add go
   through the same handler/signal (single choke point), so refusal is
   uniform. Import: `validateDesign` gains a cycle section (paths shown);
   the doc format stays 0.8.
5. **Dotted edges via native per-edge line style (final).** Initially taken
   as an app-side render bridge (plan B: no push access to the owner repo
   from the working environment); the owner then prepared the library change
   directly: `dataPipes` **0.2.2** (branch `feat/edge-line-style`, tag
   `v0.2.2` — per-edge `lineStyle: "solid" | "dotted"` + `lineColor`, own
   browser-mode render tests) awaits the owner's push/merge. The app-side
   shim in `PipelineCanvas` was removed again and the pin moved to
   `github:digital-codes/dataPipes#semver:~0.2.2`; after the push, one
   `npm install` regenerates the lockfile. (Verification note: the local
   verification ran against the 0.2.2 build via a temporary `file:` install;
   the semantics of the native `drawEdgeLine` and the removed shim copy are
   identical — same dash pattern `setLineDash([4, 6])`, same color override
   precedence.)
6. **States derived, never persisted.** On story/design import all
   non-source nodes start `stale` (sources `valid` when they have data) and
   the tracker immediately pushes a propagation pass — matching "load story
   then it settles" behaviour.

## Risks / Trade-offs

- Re-running downstream on every change could compute more than strictly
  necessary — mitigation: only the reachable subgraph, and only nodes whose
  inputs changed (dirty-tracking by tracker version counters).
- Classes with partial UPD plumbing keep emitting; tracker triggers must be
  idempotent so double-triggers don't double-run (dedupe by recompute keys).
- The `needs-config` heuristic (`configured` flag) is per-class truth; nodes
  whose flag semantics are off would show needs-config wrongly — validate
  with the real demo stories (simplified-playgrounds exercises joins/renames).
- dataPipes bump touches a pinned dependency — low risk, owner repo, no API
  break (additive field).
- Cycle refusal may "break" previously-draggable (but always non-computable)
  loops — intended; message explains it.
