# Tasks

> Phase 04 of `datencafe-modernization` (see `docs/change-breakdown.md`;
> hand-over notes in `docs/phase-01-notes.md`, phase 03 hand-over + phase 04
> sections). Adds capability `node-graph-editor`. Library work happens on a new
> branch of the local fork `~/repos/dataPipes` (commit-only, never push
> `origin`), app work on the datencafe fork `~/repos/datencafe` (branch
> `split-01-shell-and-mobile`, split-03 commits on top). Spike containment per
> design D1: if group 1 fails, stop without touching the app.
> Keep `npm run typecheck` + `npm test` green per task (datencafe CI gates).

## 1. dataPipes library additions (~/repos/dataPipes)

- [x] 1.1 In `~/repos/dataPipes`: create branch `split-04-graph-editor` from `main`, bump package version to 0.2.0 — verified by `git branch --show-current` and `package.json`
- [x] 1.2 In `~/repos/dataPipes/src/DataPipes.ts`: input ports (`inputs: {id, kind?}[]`, `outputKind`) + `EdgeConfig.toPort`; `addEdge` enforces declared-input check, single-edge-per-input occupancy (rebind frees previous) and kind compatibility; unit tests for occupied/kind/undeclared rejection + free-on-rebind/free-on-remove in `test/DataPipes.test.ts` — verified by `npm test`
- [x] 1.3 In `~/repos/dataPipes/src/DataPipes.ts`: drag edge-creation — `startEdge(id)`/`cancelEdge()`, pointer-follow preview, callback states `edgeTarget {from, to, freeInputs}` and `edgeCancel`; pointer-event simulation tests — verified by `npm test`
- [x] 1.4 In `~/repos/dataPipes/src/DataPipes.ts`: edge hit-testing completed — `removeEdge` by id, long-press callback `edgeHold`, `removeNode` reports dropped connected edges; tests for hit-test select + removal reports — verified by `npm test`
- [x] 1.5 In `~/repos/dataPipes/src/DataPipes.ts`: node visuals — shapes `rect`/`roundrect`/`octagon`, decoded-image cache for icons (no per-render `Image.decode`), label/colour parity knobs; tests for cache reuse + shape/state — verified by `npm test`
- [x] 1.6 In `~/repos/dataPipes/src/DataPipes.ts`: interaction events — long-press `nodeHold` (>=600 ms without move), `nodeSelect` on selection change, drag move keeps edges attached (positions re-read at render); tests via simulated pointer sequences — verified by `npm test`
- [x] 1.7 In `~/repos/dataPipes/src/DataPipes.ts`: deterministic JSON round-trip — `toJSON`/`fromJSON` (nodes+edges, sorted by id, coordinates rounded to 0.1, ports/kinds included, occupancy restored); round-trip equality tests — verified by `npm test`
- [x] 1.8 In `~/repos/dataPipes/src/DataPipes.ts`: viewport completion — `fitToContent(padding?)`, `zoomLimits {min,max}` replacing hard-coded clamp, `pan`, `png({bg, maxWidth})` dataURL export; tests for fit math, clamp bounds, png dataURL shape — verified by `npm test`
- [x] 1.9 In `~/repos/dataPipes`: `npm run build` clean, full `npm test` suite green, `npm pack` → move tarball to `~/repos/datencafe/vendor/datapipes-0.2.0.tgz` — verified by tarball present and suite exit 0

## 2. datencafe dependency swap (~/repos/datencafe)

- [x] 2.1 In `~/repos/datencafe/.gitignore` + `package.json`: gitignore exception for `vendor/datapipes-0.2.0.tgz`, dependency `"datapipes": "file:vendor/datapipes-0.2.0.tgz"`, `npm install`; still on cytoscape elsewhere — verified by `npm ls datapipes` resolving and `npm run typecheck` green

## 3. Pipeline mapping + serialisation shim (~/repos/datencafe/src/services)

- [x] 3.1 In `~/repos/datencafe/src/services/pipelineGraph.ts` (new): node visual mapping from node type (`chart/table→rect #0f0`, `proc→roundrect #000`, `input/gen→octagon #00f`, default→circle #f0), icon = nodeTypes thumb, node size/label; new-node viewport-placement helper; unit tests for each type mapping — verified by `npm test` (jsdom, pure functions)
- [x] 3.2 In `~/repos/datencafe/src/services/pipelineGraph.ts`: design-JSON flow compat shim — `flowToPipeline` (deterministic `elements` export: node data `id,name,ports,type`, edge data `id,source,target,port,type`, occupancy derived from edges, sorted/rounded) and `pipelineToFlow` (accepts old full cytoscape dumps: data+position only, seeds port occupancy); round-trip + legacy-fixture unit tests — verified by `npm test`

## 4. PipelineCanvas component (~/repos/datencafe/src/components)

- [x] 4.1 In `~/repos/datencafe/src/components/PipelineCanvas.vue` (new): DataPipes lifecycle on mount (container-sized canvas), callback→Vue-emit translation (`nodeHold`, `edgeHold`, `edgeTarget`, `edgeCancel`, `nodeSelect`, `up`), public methods (addNode/removeNode/removeEdge/startEdge/clear, fit/pan/zoom passthroughs, animateNode, toJSON/fromJSON, png), keep-alive `onActivated` re-fit — verified by `npm run typecheck` zero errors and component unit test for mount + emit mapping (no-canvas stub)

## 5. WorkFlow.vue migration (~/repos/datencafe/src/components)

- [x] 5.1 In `~/repos/datencafe/src/components/WorkFlow.vue`: replace cytoscape init (`flowInit`) with PipelineCanvas ref + event wiring; delete style/elements/layout/edgeOptions/eh definitions — verified by `npm run typecheck`
- [x] 5.2 In `~/repos/datencafe/src/components/WorkFlow.vue`: `newNode()` creates instance via nodeFactory and draws via PipelineCanvas (viewport-centre stagger placement, ports map, addViz emit, nodeList push) — matched by headless check in 6.3
- [x] 5.3 In `~/repos/datencafe/src/components/WorkFlow.vue`: edge creation — ctx "connect" → `startEdge`; `edgeTarget` → free-input check (auto-bind single input, `InputselPopover` for several, incompatible/cancelled → no edge + user informed), then `addEdge` + `msgOn("UPD-<id>", port)` + root-data kick (ehcomplete semantics) — verified by pipeline-level tests in 1.3 and headless flow 6.3
- [x] 5.4 In `~/repos/datencafe/src/components/WorkFlow.vue`: removal paths — node long-press ctx chain per instance type (config/upload/download/connect/remove with generator stop + delViz), edge long-press → remove menu, `removeEdge` → `msgOff` + input freed, node removal detaches every dropped edge listener — verified by headless flow 6.3
- [x] 5.5 In `~/repos/datencafe/src/components/WorkFlow.vue`: design JSON — `initFlow` imports via `pipelineToFlow` (fromJSON + instance/signal seeding untouched), `generateFlowUrl` exports via `flowToPipeline` (flow shape `elements` subset, ports/sigs preserved), `clearFlow` resets canvas + messaging + providers — verified by round-trip tests in 3.2 and headless upload 6.3
- [x] 5.6 In `~/repos/datencafe/src/components/WorkFlow.vue`: print/screenshot via PipelineCanvas `png` (fit, white bg, maxWidth 1280/1920), `NODEANIMATE` → `animateNode` star flicker, `RESIZE` signal + keep-alive activation re-fit — verified by headless PDF/PNG flow 6.3

## 6. Dependencies, records, verification (~/repos/datencafe, ~/repos/datencafe-upgrade)

- [x] 6.1 In `~/repos/datencafe/package.json`: remove `cytoscape`, `cytoscape-edgehandles`, `@types/cytoscape`, `@types/cytoscape-edgehandles`; delete the type-only `cytoscape-context-menus` remnants in `WorkFlow.vue`; `npm install` — verified by `npm run typecheck` zero errors and no `cytoscape` in lockfile resolution
- [x] 6.2 In `~/repos/datencafe/tests`: vitest suite green including new `tests/pipelineGraph.test.ts` (mapping + shim) and existing popover/store tests unaffected — verified by `npm test`
- [x] 6.3 In `~/repos/datencafe`: headless smoke (chromium, drive.mjs pattern from split-03) — design-JSON flow upload → node add → connect → chart renders → PDF/doc PNG export → design export/import round-trip keeps nodes, positions, ports, sigs — verified by driver run completing all steps
- [x] 6.4 In `~/repos/datencafe/README.md`: libraries section (dataPipes replaces cytoscape); in `~/repos/datencafe-upgrade/docs/phase-01-notes.md`: bundle-size record before/after (WorkFlow chunk) — verified by notes committed with both numbers

## 7. Owner-feedback fixes: gestures, export quality, HiDPI (~/repos/dataPipes, ~/repos/datencafe)

- [x] 7.1 In `~/repos/dataPipes/src/DataPipes.ts`: canvas gestures replacing the cytoscape interaction layer — wheel/trackpad zoom to cursor (incl. ctrl-pinch gesture, clamped to `zoomLimits`) and background drag-pan (single pointer; two-background-pointer pinch zoom); node/edge grab keeps precedence — verified by pointer/wheel simulation tests in `test/DataPipes.test.ts` (transform math + hit-testing after pan/zoom)
- [x] 7.2 In `~/repos/dataPipes/src/DataPipes.ts`: HiDPI rendering — devicePixelRatio-aware canvas backing store (capped 2) with CSS-size layout, DPR-correct redraw and DPR-independent hit-testing — verified by build + suite on dpr-1 test env and visually in headless smoke
- [x] 7.3 In `~/repos/dataPipes/src/DataPipes.ts`: content-fitted `png({bg, maxWidth})` — raster of the graph bounding box (+ margin) rendered at high pixel scale instead of the full raw canvas stamp — verified by offscreen-dimension/unit checks and pdf-flow assertion in the smoke driver
- [x] 7.4 In `~/repos/dataPipes`: version 0.2.1, suite green, `npm pack` → `~/repos/datencafe/vendor/datapipes-0.2.1.tgz`, dependency pin + lockfile refresh + `npm install` — verified by `npm ls datapipes` and `npm run typecheck` in datencafe
- [x] 7.5 In `~/repos/datencafe`: `fitToContent` default margin campaign (larger fit padding), pdf work-pane raster now content-fitted (naturalWidth assertion in smoke), full vitest + typecheck + headless smoke green — verified by driver run incl. wheel-zoom/pan steps
- [x] 7.6 In `~/repos/datencafe-upgrade/docs/phase-01-notes.md` + `~/repos/datencafe/README.md`: record gesture layer/HiDPI/png behaviour + new bundle number — verified by notes committed
- [x] 7.7 In `~/repos/datencafe/src/classes` (owner bug report: 4 charts on one generator — edge drop silenced the siblings): scoped `msgOff` — mitt `off(type)` dropped every listener of the shared `UPD-<src>` signal; `DcNode.listenSignal`/`unlistenSignal` (per-instance handler registry + `off(type, handler)`, idempotent) adopted by all 15 node classes; regression test `tests/signalDetach.test.ts` + headless multi-chart edge-drop scenario — verified by 88/88 vitest and 35/35 smoke assertions

## Workflow follow-up

- Owner review/verification pass of the rebuilt web bundle (`datencafe-web-dist.zip`) on the real Apache host + mobile WebView per phase notes.
- Archive `split-04-graph-datapipes` (`/opsx-archive`) once owner-verified; split-03 archive decision still pending with owner.
