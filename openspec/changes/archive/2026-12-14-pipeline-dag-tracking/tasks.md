# Tasks

## 1. DAG tracker service

- [x] 1.1 New `src/services/pipelineDag.ts`: graph build from flow edges, reachability/reach-set queries, cycle detection (`findCyclePath` reports the offending path), per-node state store (`valid/stale/needs-config/computing`) with output versions + consumed snapshots for dirt tracking.
- [x] 1.2 Propagation engine: `evaluate()` re-derives states in topological order — PURE state derivation, no side effects. The original rescue-upstream-kick design caused a recompute livelock on multi-hop chains (each kick-produced compute bumped an upstream version, re-arming the next kick — thousands of `UPD-N*` recomputes in seconds, high CPU; live report "Demo: Einfache Kombination mehrerer Datenquellen"). Emission stays with the per-class UPD signal net, which forwards reliably.
- [x] 1.3 Unit tests (`tests/pipelineDag.test.ts`, 10 cases): DAG build, cycle path detection, needs-config for unconfigured ready nodes, configured-intermediate chain percolation, stale propagation, lagging-node stays stale (no side-effect kicks), `edgeWouldCycle`, structural edits + forgets.

## 2. Acyclicity at the editor boundary

- [x] 2.1 WorkFlow `wireEdge` (the single choke point used by drag connect, agent tool and journal re-add): reachability check `edgeWouldCycle(from, to)` before `addEdge`, refusal with the pipeline-is-acyclic message.
- [x] 2.2 `validateDesign` (designDoc.ts) cycle section: error naming the offending path (`"Design contains a cycle "A -> B -> A" — pipelines must be acyclic"`); new fixture in `tests/designDoc.test.ts`.
- [x] 2.3 Tests: loop refused on the wireEdge path (unit verified via edgeWouldCycle + the choke-point placement); cyclic import refused (designDoc test).

## 3. Canvas visuals

- [x] 3.1 PipelineCanvas: timer race replaced by pulse counting (`beginPulse` + open-pulse counter per node; the class shape is captured once per batch and restored exactly when the last pulse ends).
- [x] 3.2 Datapipes native support prepared by the owner (branch `feat/edge-line-style`, tag `v0.2.2`, awaiting push): `EdgeConfig.lineStyle`/`lineColor` with own render tests (48 passing, above the previous 45). The temporary app-side shim was REMOVED again; the pin is now `#semver:~0.2.2` — after the push/merge run `npm install` to regenerate `package-lock.json`.
- [x] 3.3 WorkFlow wiring: NODEANIMATE → tracker pulse + canvas pulse; config dialogs → `configChanged`; wire/remove edges and nodes → tracker updates; state → dotted/solid edges via `applyEdgeStyles`.
- [x] 3.4 Boot-level verification (headless Chromium, /work): canvas mounts, no page errors, patched render path active; automated coverage through the pulse-safety test. The star-restore and dotted visuals on a REAL multi-node session (tmp/activated.png scenario) need the owner's live check in the dev session — noted for handover.

## 4. Import/integration

- [x] 4.1 Story/design import: derived settle pass (`dag.resetAll()` — sources with data valid, downstream stale, configured chains kicked through); no state persisted (format 0.8 unchanged); `clearFlow` resets the tracker.
- [x] 4.2 `tests/storyAssets.test.ts` stays green; designRoundTrip suite (the multi-hop story-equivalent with shuffled legacy import) green.
- [x] 4.3 Livelock fix for the reported demo: headless verification of "Demo: Einfache Kombination mehrerer Datenquellen" (18 nodes) — import settles (console counts freeze, zero repeated recomputes, zero page errors). Two follow-up defects from the same run fixed with the chart classes: (a) the silent-stall kick livelock (removed, see 1.2), (b) `Column "undefined" does not exist` — the four chart classes (BarPlot/LinePlot/ScatterPlot/HistoPlot) drew from EMPTY frames (`cols[len-1]` → undefined → dflib throw) during import churn; the draws now bail on zero-column frames.

## 5. Docs and verification

- [x] 5.1 Docs: no stale propagation/activation statements found (grep NODEANIMATE/UPD/animate/stall — only phase-08-handover hits an unrelated string); `docs/design-json.md` unchanged (format-only).
- [x] 5.2 `npm run typecheck && npm test` green (255 tests), production build emits.
