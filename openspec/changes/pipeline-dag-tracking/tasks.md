# Tasks

## 1. DAG tracker service

- [ ] 1.1 New `src/services/pipelineDag.ts`: graph build from flow edges, reachability/reach-set queries, cycle detection (report a path), per-node state store (`computing/valid/stale/needs-config`) with version counters for dirty-tracking.
- [ ] 1.2 Propagation engine: on change at node X (data/config/structure), re-evaluate the reachable downstream subgraph in topological order; dedupe double triggers (recompute keys); expose `setComputing(id, on)` with pulse counting.
- [ ] 1.3 Unit tests: DAG build, cycle path detection, propagation across a chain with a configured intermediate, branch fan-out with a needs-config branch, edge removal invalidates feed.

## 2. Acyclicity at the editor boundary

- [ ] 2.1 WorkFlow connect handler (single choke point used by drag, agent tool and journal re-add): reachability check target→source, refuse with the pipeline-is-acyclic message, wire refusal into the connect-check reporting.
- [ ] 2.2 `validateDesign` (designDoc.ts): cycle section with error + refusable message; update `tests/designDoc.test.ts` fixtures and the story-asset test expectations accordingly.
- [ ] 2.3 Tests: loop refused on manual/agent/journal paths; cyclic import refused.

## 3. Canvas visuals

- [ ] 3.1 PipelineCanvas: replace the setTimeout race in `animateNode` with counter-based `setComputing` (star strictly transient, restore from the stored class shape).
- [ ] 3.2 Datapipes: add `lineStyle: "solid" | "dotted"` (+ optional line color) to `EdgeConfig` rendering, bump the pinned owner-package version, regenerate lockfile.
- [ ] 3.3 WorkFlow/Canvas wiring: tracker state → node star + edge dotted/solid styling (on change, on import settle pass, on story load).
- [ ] 3.4 Manual/visual check mirroring `tmp/activated.png`: processing + output nodes return to their class shapes after compute; edges feeding unconfigured runs render dotted.

## 4. Import/integration

- [ ] 4.1 Story/design import: derived settle pass (sources valid with data, non-sources stale → propagation); no state persisted in documents (format 0.8 unchanged).
- [ ] 4.2 Demo-story regression: `tests/storyAssets.test.ts` stays green; one flow-level test drives a multi-hop story (simplified-playgrounds class of graph) and asserts the output node update fires from a single source change.

## 5. Docs and verification

- [ ] 5.1 `docs/` grep for UPD/propagation/activation descriptions and update (design-json.md stays format-only; find the right doc for pipeline semantics, e.g. phase notes/agent docs untouched).
- [ ] 5.2 `npm run typecheck && npm test` green; build emits; manual compare against the defect screenshot.
