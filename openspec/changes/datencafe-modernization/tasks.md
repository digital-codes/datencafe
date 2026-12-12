# Tasks

> Status notes: Q2 is **decided** — TensorFlow.js is dropped and the ML demos are
> reimplemented in-house (group 8); the compute backend remains a spike. The
> agentic interface is now specified (D14); group 11 implements it.

## 1. Project scaffold and toolchain (app-shell, typescript-quality)

- [ ] 1.1 In `datencafe`: replace Vue CLI with Vite (`vite.config.ts`, `index.html`, remove `vue.config.js`, `babel.config.js`)
- [ ] 1.2 In `datencafe/package.json`: add `vuestic-ui`, `vite`, `@vitejs/plugin-vue`; remove `@vue/cli-*`, `@ionic/cli`
- [ ] 1.3 In `datencafe`: set up Vuestic UI plugin, theme provider and a shared layout replacing `ion-*` shell
- [ ] 1.4 In `datencafe`: migrate `src/router/index.ts` off `@ionic/vue-router` to `vue-router`
- [ ] 1.5 In `datencafe`: rewrite `src/views/*.vue` and `src/components/*.vue` off Ionic components
- [ ] 1.6 In `datencafe`: unify `tsconfig.json` to strict and add a shared strict base config for libs
- [ ] 1.7 In `datencafe`: switch test runner to vitest; remove jest config and `@vue/test-utils` jest setup

## 2. Data engine migration (data-engine)

- [ ] 2.1 In `dflib`: add missing `join` modes (outer/right) and expose dtype inference used by specs
- [ ] 2.2 In `datencafe/src/classes/DcNode.ts`: replace the `danfojs` import/`dfd` facade with `dflib` + `dfConverters`
- [ ] 2.3 In `datencafe/src/classes/*`: repoint each data node (`LoadCsv`, `LoadJson`, `AddCols`, `AddRows`, `RenameCols`, `SelRows`, `SelCols`, `JoinData`, `GrpItems`, `ScalarMath`, `LinRegress`, `KmeansCluster`) to `dflib`
- [ ] 2.4 In `datencafe`: remove all `@tensorflow/tfjs` imports (incl. `SketchPop`, `CamPop`); move image pre-processing (grayscale/resize/normalise) to Canvas/`dfConverters`
- [ ] 2.5 In `datencafe`: carry schema via `dflib` dtypes; keep the `DataSpecs` (port/columns/types) propagation
- [ ] 2.6 In `datencafe`: repoint `RealTime` (WebSocket generator) to dflib; type the socket (remove `any`); make the endpoint/topic configurable (drop the hardcoded host)
- [ ] 2.7 In `datencafe`: verify live streaming under the new stack — per-message row append + downstream update, no auto-connect on story load, optional redraw throttle
- [ ] 2.8 In `datencafe/test`: add golden unit tests comparing node outputs before/after the swap

## 3. Visualization migration (visualization)

- [ ] 3.1 In `datencafe/package.json`: add `echarts`/`vue-echarts` and `leaflet`; remove `plotly.js-dist-min`
- [ ] 3.2 In `datencafe/src/classes`: rewrite `LinePlot`, `BarPlot`, `ScatterPlot`, `HistoPlot` to render with ECharts (tree-shaken imports + canvas renderer, as in klimaDashboard's `ChartTemplate.vue`)
- [ ] 3.3 In `datencafe`: initialise ECharts with the canvas renderer so raster export works on mobile WebViews
- [ ] 3.4 In `datencafe`: implement chart image export via the ECharts canvas `getDataURL()` (or `toolbox.saveAsImage`)
- [ ] 3.5 In `datencafe`: rewrite `PointMap` to Leaflet (raster tiles + GeoJSON point/line/polygon layers); keep the tile source configurable (public tiles / tile proxy)
- [ ] 3.6 In `datencafe`: implement map image export by compositing the Leaflet map (tiles + overlay) client-side
- [ ] 3.7 In `datencafe`: keep a table view for data nodes; handle empty-data state
- [ ] 3.8 In `datencafe`: drive chart/table/map tiles from declarative config + translations (klimaDashboard tile template pattern); theme-aware
- [ ] 3.9 In `datencafe`: repoint the danfo `.plot()` demo components (`PipelineDemo.vue`, `SelectTable.vue`) onto the in-house plotter
- [ ] 3.10 In `datencafe/test`: add component tests for chart render/update, map render and image export

## 4. Graph editor migration (node-graph-editor)

- [ ] 4.1 In `dataPipes`: add port-aware connecting, hit-testing and edge validation APIs
- [ ] 4.2 In `datencafe`: add a `PipelineCanvas.vue` wrapper over `dataPipes` exposing add/select/config/remove and pan/zoom/fit
- [ ] 4.3 In `datencafe/src/components/WorkFlow.vue`: replace cytoscape usage with `PipelineCanvas`
- [ ] 4.4 In `datencafe/package.json`: remove `cytoscape`, `cytoscape-edgehandles`, `@types/cytoscape*`
- [ ] 4.5 In `datencafe`: reimplement node data preview/download against the new canvas
- [ ] 4.6 In `datencafe/test`: add component tests for the canvas (add/connect/delete/select)

## 5. Excel ingestion (dataset-io)

- [ ] 5.1 In `datencafe/src/classes/LoadExcel.ts`: use `xlsxReader` (`getWorksheetNames`, `readWorksheetByName`) instead of SheetJS
- [ ] 5.2 In `datencafe/package.json`: remove `xlsx`
- [ ] 5.3 In `datencafe/test`: add tests for worksheet selection and shared-string parsing

## 6. CORS strategy and file bridge (dataset-io)

- [ ] 6.1 In `datencafe/src/services/TestFetch.ts` + `DcNode.fetchFile`: formalise the 3-step strategy (direct -> proxy -> manual)
- [ ] 6.2 In `datencafe`: name serverless downloads `datencafe-<nodeId>-<originalName>` (confirmed convention)
- [ ] 6.3 In `datencafe`: implement the upload bridge — parse `<nodeId>` from the filename and route the blob to that node, resuming loading (replace stub `DcNode.upload()`)
- [ ] 6.4 In `datencafe`: update the `IFRAME`/`URLOADPREFIX` signalling to carry the node id convention, not a bare URL
- [ ] 6.5 In `datencafe/test`: add a unit test for the filename parse/route round trip

## 7. Proxy hardening (dataset-io)

- [ ] 7.1 In `datencafe`: deduplicate `server/` and `public/php/` proxies into one hardened script
- [ ] 7.2 In the proxy: verify the JWT signature with the public key (fix `corsProxyExec.php` jti-only check)
- [ ] 7.3 In the proxy: add fetch-target allow-listing and block private/link-local/loopback (SSRF)
- [ ] 7.4 In the proxy: move `jti`, key paths and user list to config; delete committed `users.csv`, `*.pem`, `/home/akugel/...` paths
- [ ] 7.5 In the proxy: replace removed `FILTER_SANITIZE_STRING`; stop passing tokens via URL in `tileProxy.php`
- [ ] 7.6 In the repo: add a secret-scan step to CI

## 8. ML lab — drop TensorFlow, keep the demos (ml-lab)

- [ ] 8.1 In `datencafe`: remove `@tensorflow/tfjs` / `@tensorflow/tfjs-node`; confirm no tf import remains in `src/`
- [ ] 8.2 In `datencafe`: reimplement kNN, linear/logistic regression and k-means over `dflib` (with tests)
- [ ] 8.3 In `datencafe`: reimplement the shape-classifier demo (`info/ml/tfImage`) in-house over `dflib`/`dfConverters` (data generation, forward pass, weight update, evaluation)
- [ ] 8.4 In `datencafe`: implement both backends — WebGPU (WGSL) primary, WASM fallback (no plain-JS-only path) — for the 64x64 classifier; verify equivalent results within tolerance (see design D11)
- [ ] 8.5 In `datencafe`: instrument each training step with timing so the computational cost/time budget is displayed (quick vs normal workload)
- [ ] 8.6 In `datencafe`: model/data export + reload in the in-house format (no tfjs serialization)
- [ ] 8.7 In `datencafe/test`: add tests for the algorithms, backend equivalence (within tolerance) and the timed-step reporting

## 9. Design exchange (design-exchange)

- [ ] 9.1 In `datencafe/src/classes/DcNode.ts`: include `specs` in the serialised node (`json()`), and restore it on load
- [ ] 9.2 In `datencafe/src/components/WorkFlow.vue`: replace the `DelayTimer(1000)` race with topological, dependency-ordered node initialisation
- [ ] 9.3 In `datencafe`: defer configuration of schema-dependent nodes until inputs are ready; never reset saved choices to defaults
- [ ] 9.4 In `datencafe/src/components/WorkFlow.vue`: keep full/lightweight export and version checks; add clear errors
- [ ] 9.5 In `datencafe/test`: add export->import integration test asserting configs and choices survive (join keys, renames, order-independence)

## 10. Mobile packaging (mobile-shell)

- [ ] 10.1 In `datencafe`: upgrade Capacitor (`@capacitor/*`) 4 -> 8 and run `cap sync`
- [ ] 10.2 In `datencafe`: rebase `android/`/`ios/` projects on the new Capacitor templates
- [ ] 10.3 In `datencafe`: verify file-pick import, glyph rendering (fonts/emoji), and app-lifecycle/state preservation on device

## 11. Agent assistant (agent-assistant)

- [ ] 11.1 In `datencafe`: add the `/php` chat proxy — holds keys, reuses the `UserStore` JWT, enforces tiers ("any"→local Ollama, authenticated→remote); per-model endpoint/key/id + tier membership read from `config.ini`; commit a `config.ini.example`, git-ignore the runtime config
- [ ] 11.2 In `datencafe`: add the chat panel component (docked on wide screens; own route/modal on mobile) sharing the workbench state
- [ ] 11.3 In `datencafe`: implement read tools — `getCatalog()` (node types + option schemas, including hidden/experimental types such as `realtime`), `getState()` (nodes/options/edges/DataSpecs), `getPreview(nodeId)`
- [ ] 11.4 In `datencafe`: implement the client-side tool loop, supporting native tool-calling and a strict-JSON action fallback
- [ ] 11.5 In `datencafe`: implement write tools — `addNode`/`configureNode`/`connectNode`/`removeNode` via `nodeFactory`/`configure`/`msgOn`, validated against real schemas
- [ ] 11.6 In `datencafe`: write mode — direct by default, review via the existing "advanced" setting (`UserStore.expert`); record applied-change history (revert logged as a new entry) supporting "revert" and "modify <feature>"
- [ ] 11.7 In `datencafe`: implement dataset recommendations over a configurable catalogue index (committed `datasets.template.json`), turning a choice into `loadcsv`/`loadexcel`/`loadgeo` nodes
- [ ] 11.8 In `datencafe`: bound each run (conservative step/token cap) and read context (≤5 preview rows per node); graceful no-provider and provider-error states
- [ ] 11.9 In `datencafe`: answer in the UI locale (de/en)
- [ ] 11.10 In `datencafe/test`: tests for tool validation (invalid actions rejected), apply/revert history, JSON fallback and no-provider degradation

## 12. Cross-cutting quality (typescript-quality)

- [ ] 12.1 In `dflib`, `dfConverters`, `xlsxReader`, `dataPipes`: confirm strict TS build + existing vitest suites pass
- [ ] 12.2 In `datencafe`: add CI workflow that type-checks and runs the full test suite
- [ ] 12.3 In `datencafe/docs`: document the new architecture, run/test commands and the file-bridge convention
