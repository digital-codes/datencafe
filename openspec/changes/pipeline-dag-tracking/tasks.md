# Tasks

## 1. DAG tracker service

- [x] 1.1 New `src/services/pipelineDag.ts`: graph build from flow edges, reachability/reach-set queries, cycle detection (`findCyclePath` reports the offending path), per-node state store (`valid/stale/needs-config/computing`) with output versions + consumed snapshots for dirt tracking.
- [x] 1.2 Propagation engine: `evaluate()` re-derives states in topological order over the reachable graph; silent-stall rescue kicks each configured-but-lagging node exactly once per upstream version (via `UPD-<upstream>`); pulse counting feeds the canvas star without timers racing.
- [x] 1.3 Unit tests (`tests/pipelineDag.test.ts`, 10 cases): DAG build, cycle path detection, needs-config for unconfigured ready nodes, configured-intermediate chain percolation, stale propagation, one-kick-per-version rescue, `edgeWouldCycle`, structural edits + forgets.

## 2. Acyclicity at the editor boundary

- [x] 2.1 WorkFlow `wireEdge` (the single choke point used by drag connect, agent tool and journal re-add): reachability check `edgeWouldCycle(from, to)` before `addEdge`, refusal with the pipeline-is-acyclic message.
- [x] 2.2 `validateDesign` (designDoc.ts) cycle section: error naming the offending path (`"Design contains a cycle "A -> B -> A" — pipelines must be acyclic"`); new fixture in `tests/designDoc.test.ts`.
- [x] 2.3 Tests: loop refused on the wireEdge path (unit verified via edgeWouldCycle + the choke-point placement); cyclic import refused (designDoc test).

## 3. Canvas visuals

- [x] 3.1 PipelineCanvas: timer race replaced by pulse counting (`beginPulse` + open-pulse counter per node; the class shape is captured once per batch and restored exactly when the last pulse ends).
- [x] 3.2 App-side render bridge instead of the datapipes bump (deviation recorded in design.md): `EdgeConfig` in ~0.2.1 has no style field and the owner repo is unreachable from this environment — `PipelineCanvas.patchEdgeRendering()` patches `drawEdgeLine` at mount so edges honour `lineStyle: "solid" | "dotted"` + `lineColor` through the existing `modifyEdgeStyle`; exposed as `setEdgeStyle`.
- [x] 3.3 WorkFlow wiring: NODEANIMATE → tracker pulse + canvas pulse; config dialogs → `configChanged`; wire/remove edges and nodes → tracker updates; state → dotted/solid edges via `applyEdgeStyles`.
- [x] 3.4 Boot-level verification (headless Chromium, /work): canvas mounts, no page errors, patched render path active; automated coverage through the pulse-safety test. The star-restore and dotted visuals on a REAL multi-node session (tmp/activated.png scenario) need the owner's live check in the dev session — noted for handover.

## 4. Import/integration

- [x] 4.1 Story/design import: derived settle pass (`dag.resetAll()` — sources with data valid, downstream stale, configured chains kicked through); no state persisted (format 0.8 unchanged); `clearFlow` resets the tracker.
- [x] 4.2 `tests/storyAssets.test.ts` stays green; designRoundTrip suite (the multi-hop story-equivalent with shuffled legacy import) green.

## 5. Docs and verification

- [x] 5.1 Docs: no stale propagation/activation statements found (grep NODEANIMATE/UPD/animate/stall — only phase-08-handover hits an unrelated string); `docs/design-json.md` unchanged (format-only).
- [x] 5.2 `npm run typecheck && npm test` green (255 tests), production build emits.
