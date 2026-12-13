# Design

## Context

datencafe is a Vue 3 + TypeScript SPA for teaching data science through visual
pipelines. It currently uses Ionic 6 for the shell, cytoscape.js for the graph,
danfojs (browser build, imported from source) plus TensorFlow.js for data/ML,
and SheetJS `xlsx` for spreadsheets, all packaged with Vue CLI/webpack and
Capacitor 4. Tests exist but are thin (Jest/ts-jest, a couple of specs).

The owner maintains lighter in-house replacements and a reference stack:

```
  datencafe (today)                  target (this design)
  ------------------                 --------------------
  Vue CLI / webpack          -->     Vite + @vitejs/plugin-vue
  Ionic 6 UI                 -->     Vuestic UI   (as in mpyctlapp)
  cytoscape + edgehandles    -->     dataPipes    (canvas graph lib)
  danfojs (browser src)      -->     dflib        (DataFrame, 0 deps)
  @tensorflow/tfjs (+node)   -->     dfConverters (tensor/image <-> df)
  xlsx (SheetJS)             -->     xlsxReader   (jszip only)
  plotly.js-dist-min         -->     Apache ECharts (canvas renderer)
  plotly scattermapbox       -->     Leaflet (raster-tile maps)
  @tensorflow/tfjs (+node)   -->     dropped; in-house ML over dfConverters
  Capacitor 4                -->     Capacitor 8  (as in mpyctlapp)
  jest partial TS            -->     strict TS + vitest unit/component
  PHP proxies (2 copies)     -->     one hardened proxy + static-mode bridge
```

## Goals / Non-Goals

**Goals:**
- Migrate to the light, flexible stack with the minimum practical dependency set.
- Keep every current capability (screens, nodes, save/load, CORS strategies).
- Fix design import/export correctness (ordered re-init, preserved choices).
- Complete the serverless download/upload bridge with id-based routing.
- Harden the proxy path and remove committed secrets / hardcoded paths.
- Full strict TypeScript and a real automated test suite.
- Add an agentic assistant that is pipeline-aware and educational.

**Non-Goals:**
- Performance tuning for its own sake (removing heavy deps is the win we take).
- Rewriting the PHP proxy as a new service; it stays optional and minimal.
- Changing the curriculum/story content.
- Multi-user/server-side data storage.

## Decisions

### D1. Target stack = Vite + Vue 3 + Vuestic UI (mpyctlapp reference)
Adopt the build/UI stack already proven in `mpyctlapp` to reduce unknowns.
Alternatives: keep Vue CLI (rejected: legacy webpack, heavy), Vuetify/Pinia UI
(rejected: heavier, no in-house reference). Consequence: every `ion-*` component
and `@ionic/vue-router` usage is rewritten to Vuestic equivalents + `vue-router`.

### D2. Graph = in-house dataPipes instead of cytoscape
`dataPipes` already provides canvas nodes, edges, shapes, icons, pan/zoom/select
and an event callback — the subset datencafe needs. It needs additions for
port-aware connecting and hit-testing. Alternatives: keep cytoscape (rejected:
large, DOM-based, unmaintained in this fork). Consequence: node/edge authoring
logic moves into a `PipelineCanvas` wrapper component.

### D3. Data = dflib + dfConverters; drop danfojs
Repoint all node operations at `dflib`'s DataFrame API. The API today
covers select/rename/add/drop/rows/cols/join/fillNA/count/valueCount/mean/min/
max/unique/transpose/toJSON/toArray/print/plot. Gaps to close in `dflib`:
`how` = outer/right in `join` (currently inner/left), and dtype inference
surfacing used by specs. `dfConverters` already does df<->tensor and
image<->tensor.

### D4. Drop TensorFlow.js; keep the ML demos in-house
TensorFlow.js is removed entirely (runtime and the `info/ml/tfImage` demo's use).
The ML teaching material — kNN, linear/logistic regression, k-means and the
shape classifier — is retained by reimplementing the required computation over
`dflib`/`dfConverters`. Image pre-processing in `SketchPop`/`CamPop` moves to
Canvas/`dfConverters`. The compute backend is decided in D11.

### D5. Excel = xlsxReader
`xlsxReader` (`getWorksheetNames`, `readWorksheetByName`, `fetchExcelFile`)
replaces SheetJS for reading. datencafe's `LoadExcel` node is repointed; write
support, if any, is dropped (out of scope).

### D6. CORS strategy unchanged in shape, fixed in behaviour
Order: direct fetch -> (if logged in) authenticated proxy -> manual download/
upload bridge. The bridge is completed: the download name follows the confirmed
convention `datencafe-<nodeId>-<originalName>`; on upload a filename matcher
parses that node id and routes the blob to that node, and the node's pending
load resumes. This replaces the current stub `DcNode.upload()` and the bare-URL
`IFRAME` signal (see dataset-io spec).

### D7. Design exchange = explicit, ordered, schema-carrying
The serialised node gains its `specs` (port/columns/types). On import, nodes are
instantiated, then initialised in topological order; schema/data-dependent
nodes (join, rename, group, addCols) rebuild options from inputs and only then
re-apply saved selections (never reset to defaults). The `DelayTimer(1000)`
race hack is replaced by awaiting store readiness per node.

### D8. Security hardening of the proxy
One proxy script (deduplicate `server/` vs `public/php/`), verifying the JWT
*signature* with the public key (the current `server/corsProxyExec.php` checks
only `jti`+expiry, which is an auth bypass), allow-listing the fetch targets and
blocking private/link-local addresses (SSRF), moving the `jti`/paths/keys to
config (no committed secrets, no `/home/akugel/...`), and replacing the removed
`FILTER_SANITIZE_STRING` (PHP 8.1+). Tiles use header auth, not token-in-URL.

### D9. TypeScript + tests
Strict `tsconfig` for app and libs; vitest (already used by the libs) as the
single test runner. Test layers: unit (dflib ops, node `updated()` logic),
component (canvas, shell), integration (export->import round trip).

### D10. Charts = Apache ECharts (canvas renderer)
Replace Plotly with Apache ECharts across the plot nodes (line/bar/scatter/
histogram). Use the ECharts **canvas** renderer so charts can still be exported
as raster images client-side via `getDataURL()` — preserving the current
image-export capability (confirmed by the owner). Table nodes keep a plain HTML
table view. Alternatives: keep Plotly (rejected by owner); ECharts SVG renderer
(rejected: different export path, less reliable on mobile WebViews).

### D11. ML compute backend: WebGPU, else WASM (decided)
The ML demos must run without TensorFlow. Backend selection is fixed by the
owner: use **WebGPU compute (WGSL shaders)** when the platform provides it,
otherwise fall back to a **WebAssembly (WASM)** backend — there is no
plain-JS-only path. The two backends must produce equivalent results within a
stated numeric tolerance. Every step is timed so the computational cost/time
budget is visible — the pedagogical point, not raw speed — and the WASM path
doubles as the correctness reference.

### D12. Maps = Leaflet, not ECharts
`PointMap` currently uses Plotly `scattermapbox` with raster tiles (OSM/BKG)
through `tileProxy.php`. ECharts core has no raster-tile basemap, so the map node
moves to **Leaflet** (already anticipated: `@types/leaflet` devDep and a
`NodeSpec.LEAFLET` enum exist). GeoJSON points/lines/polygons are drawn as
Leaflet layers over the tile base; `PointMap` is rewritten accordingly. Image
export composites the map (tiles + overlay) client-side, since ECharts
`getDataURL()` does not cover Leaflet. Alternative rejected: ECharts geo on a
static image (loses the interactive tile basemap).

### D13. Reuse klimaDashboard's chart/map tile templates
`klimaDashboard` (same owner) already implements the target visualisation stack:
`vue-echarts` with **tree-shaken** ECharts imports (`echarts/core` + only the
needed charts/components + `CanvasRenderer`), a `toolbox.feature.saveAsImage`
export, Leaflet tiles (`SimpleMap`, `TileMap`, `ChoroMap`), config-driven,
i18n'd tiles (`card.json` + `lang.json`/`*.md` per tile), and a `dflib`-based
`EchartsUtils` options builder. datencafe reuses this pattern for its
chart/table/map nodes instead of inventing its own.

### D14. Agentic interface: graph-aware chat with gated graph edits
A chat assistant sits next to the workbench (its own screen/modal on mobile).
It talks to an OpenAI-compatible chat-completions endpoint; models, endpoints
and keys come from a `config.ini`-style server configuration (a committed
`config.ini.example` documents the fields — per model: endpoint, key, id and
which access tier may use it — while the runtime config holding real keys is
git-ignored). **Access is
tiered**: the default "any" user (shared password) is limited to a local Ollama
model, while a fully authenticated user may select a remote model (e.g. IONOS
gpt-oss). The **tool loop runs client-side** (the page owns the graph); the
server is a thin proxy holding the keys, reusing the existing `/php` +
`UserStore` JWT pattern (as in `rag_demo`), and enforcing the tier limits. Tools
are typed and small:
read `getCatalog()` (node types + option schemas), `getState()` (nodes, option
values, edges, DataSpecs), `getPreview(nodeId)`; write `addNode(type, config)`,
`configureNode(id, options)`, `connectNode(src, dst, port)`, `removeNode(id)` —
each validated against the real `nodeFactory`/`configure`/`msgOn` paths, never
by mutating internal state. Writes apply **directly by default**; the existing
**"advanced" setting** (`UserStore.expert`) switches on a review mode where
writes are returned as a validated **change-set** to apply or reject. A recorded
**history** of applied changes lets the user say "revert" (logged as a new entry,
nothing discarded) or "modify <feature>". Read context is bounded (≤5 preview
rows per node) and each run has a conservative step/token cap; answers follow the
UI locale. Dataset recommendations come from a configurable catalogue index and
become `loadcsv`/`loadexcel`/`loadgeo` nodes, seeded from a committed template
(`datasets.template.json`) rather than hard-coded. Backend-agnostic: native
tool-calling or
a strict-JSON action fallback; a run is bounded by max steps/tokens. Reference
plumbing: `rag_demo` (chat pane + PHP proxy + OpenAI-compatible endpoints),
`ragExample` (OpenAI tool-calling + data-analyst tools), `riski`.

### Delivery

```
  phase 1  proxy + chat panel + endpoint setting (echo only)   plumbing
  phase 2  read-only tools: getCatalog/getState/getPreview     advice
  phase 3  gated write tools + preview/apply + undo            editing
  phase 4  searchDatasets + load-flow                          datasets
  phase 5  streaming, i18n, cost guard                         polish
```

### D15. Live-data source (WebSocket stream)
Keep the experimental `realtime` generator node (hidden from the palette but
present in `nodeFactory`) as the live-data teaching example: a browser-native
WebSocket client that subscribes to a topic and appends each message as a row
with a relative timestamp, re-signalling downstream nodes so attached charts
redraw per message. The demo stack lives in `tools/ws/` (PHP/Python ws servers
and publishers, `info/ws.md`, an M5Stack sensor feed). Migration changes:
(a) make the endpoint/topic configurable instead of a hardcoded host;
(b) type the socket (strict TS — remove `any`); (c) express the row-append and
NaN-drop on dflib instead of danfojs; (d) keep the per-message notify path (it
does not touch the plotter) with an optional redraw throttle. Design-exchange
interaction: loading a story with a `realtime` node restores its config but does
not auto-connect until enabled.

## Code-level migration notes (verified against source)

- `HistoPlot` uses a Plotly `histogram` trace; ECharts has no histogram series,
  so binning is computed client-side and rendered as a bar series.
- `TablePlot` uses a Plotly `table` trace; render an HTML table and produce the
  image via a canvas raster of that table.
- `PointMap` -> Leaflet with the same tile sources / `tileProxy` logic, GeoJSON
  point/line/polygon overlays, and a composited image export that degrades to an
  empty result when tiles are CORS-tainted.
- `LinRegress` renders a trend line + equation; the residual y-error bars in the
  current Plotly version are dropped in the ECharts port (flag for review).
- The demo components `PipelineDemo.vue` and `SelectTable.vue` call **danfojs
  `.plot()`** (danfo's bundled plotter), not `DcNode`'s plotter — they break
  when danfojs is removed and must be repointed as well.
- `klimaDashboard`'s tile convention is `src/components/tiles/<type>/<name>/`
  with `card.json` + `lang.json` + per-language `*.md`; its `tools/` also carries
  a `vectordb` + RAG instrumentation, relevant to the parked agentic interface.

## Migration order

```
  1. Scaffold: Vite + Vuestic shell, router, theming, i18n   (app-shell)
  2. Data engine: swap danfojs -> dflib, tfjs -> dfConverters (data-engine)
  3. Visualization: charts -> ECharts canvas, map -> Leaflet,
     config-driven tiles + image export                       (visualization)
  4. Graph: cytoscape -> dataPipes wrapper                    (node-graph-editor)
  5. Excel: xlsx -> xlsxReader                                (dataset-io)
  6. CORS: fix proxy auth/SSRF + complete upload bridge       (dataset-io)
  7. Design exchange: ordered import, schema-carrying nodes   (design-exchange)
  8. ML lab: drop tfjs, re-implement demos, compute spike     (ml-lab)
  9. Capacitor 4 -> 8 packaging                               (mobile-shell)
 10. Strict TS + test suites across the above                 (typescript-quality)
 11. Agent assistant: chat panel, graph tools, review-apply     (agent-assistant)
```

Steps 2, 4 and 8 are the highest-risk; step 10 is applied continuously, not only last.

## Dependency delta

```
  REMOVED (runtime)      @ionic/vue @ionic/vue-router cytoscape
                         cytoscape-edgehandles danfojs plotly.js-dist-min
                         @tensorflow/tfjs xlsx @ionic/cli @vue/cli-* (build)
  ADDED                  vuestic-ui vite @vitejs/plugin-vue
                         echarts (vue-echarts) leaflet
                         dflib dfConverters xlsxReader dataPipes
  KEPT                   vue vue-router pinia vue-i18n jose marked proj4
                         chroma-js moment-timezone
```

Note: `html2canvas` (as used by klimaDashboard) is a candidate for composited
map/table image export; add only if the ECharts `getDataURL()` path cannot cover
a given node.

## Risks / Trade-offs

- **dataPipes feature gap**: cytoscape edgehandles offer rich interaction;
  dataPipes is minimal. Mitigation: build a wrapper with port semantics first as
  a spike; keep the graph model independent of the renderer so a fallback is
  possible.
- **dflib parity**: node behaviours must match danfojs closely enough for
  teaching outputs. Mitigation: golden tests comparing operations before/after.
- **jose/PHP JWT mismatch**: signature verification must agree across PHP and
  browser (`jose` verifies RS256 today). Mitigation: integration test with real
  keys, config-driven.
- **Scope size**: this is a large, multi-part change. Mitigation: the ordered
  task list allows phased delivery; each capability is independently testable.
- **ML compute backend** (D11): WebGPU support varies across devices; the WASM
  fallback must stay fast enough for the demo's time budget. Mitigation: keep the
  WASM path as the correctness reference, time each step, and gate the heavy
  workloads to what the fallback can complete in budget.
- **Map image export** (D12): Leaflet needs a composited export path, unlike
  ECharts. Mitigation: reuse the klimaDashboard approach; verify on mobile.

## Open questions

- None currently open. (ML compute backend settled: D11.)

## Decided

- **(Q1)** Charts migrate to Apache ECharts with the canvas renderer; chart image
  export is retained via `getDataURL()` (D10). Map node moves to Leaflet (D12).
- **(Q2)** TensorFlow.js is dropped entirely; the ML demos are kept and
  reimplemented in-house over dflib/dfConverters (D4, `ml-lab` spec). **Compute
  backend: WebGPU when available, else WASM** (D11).
- **(Q3)** The serverless download/upload filename convention is fixed:
  `datencafe-<nodeId>-<originalName>` (D6, `dataset-io` spec).
- **(agentic)** Specified in D14 and the `agent-assistant` spec: chat panel +
  OpenAI-compatible provider, **tiered access** ("any" → local Ollama;
  authenticated → remote models, from `config.ini`), graph-aware read,
  dataset/operation recommendations, graph edits with **direct write by default**
  and **"advanced" review mode**, plus a change **history** supporting
  "revert" / "modify <feature>".
