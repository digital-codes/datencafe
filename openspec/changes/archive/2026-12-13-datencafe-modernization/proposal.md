> **SUPERSEDED 2026-12-13 (owner decision):** the shipped state supersedes this
> umbrella plan. All capability requirements it drafted were merged into the
> main specs by the applied split-01..08 changes and the archived
> agent-smallmodel-tuning change; the remaining 66 tasks are closed by
> supersession (ml-lab retired 2026-12-13 — see docs/ml-tensorflow-legacy.md;
> plotly retired by echarts). Manual archive move, no delta merge.

# Proposal

## Why

datencafe is an educational data-science tool whose UI layer (Ionic 6), graph
layer (cytoscape.js), data layer (danfojs + TensorFlow.js) and packaging
(Capacitor 4) are all outdated, heavy and partly unmaintained, which makes the
code hard to teach from and hard to extend. The project owner maintains lighter
in-house replacements for most of these libraries (dflib, dfConverters,
xlsxReader, dataPipes) and two reference apps (mpyctlapp: Vite + Vuestic UI +
Capacitor 8; klimaDashboard: Vite + Vuestic UI + vue-echarts + Leaflet with
config-driven, i18n'd chart/map tiles). This change plans the migration to that
lighter, more flexible stack and fixes the two long-standing functional
defects (CORS file exchange, design import) while keeping datencafe an
educational tool for fundamental data science on open data.

## What Changes

- **BREAKING** Replace the Ionic 6 UI kit (and Vue CLI/webpack build) with Vue 3 + Vite + Vuestic UI, following the mpyctlapp reference stack. **BREAKING** Upgrade Capacitor 4 -> current major (Capacitor 8).
- Replace cytoscape.js + cytoscape-edgehandles with the in-house canvas library `dataPipes` for the pipeline editor.
- Replace Plotly charts with Apache ECharts (canvas renderer); chart image export is retained using the ECharts canvas `getDataURL` capability.
- Render the map node with a mapping library (Leaflet) instead of ECharts, because ECharts core cannot render raster-tile basemaps; adopt config-driven, i18n'd chart/map tiles following the `klimaDashboard` template pattern.
- **Drop TensorFlow.js entirely.** Keep the ML teaching material (k-nearest neighbours, linear/logistic regression, k-means, and the small CNN shape-classifier from `info/ml/tfImage`) by reimplementing the needed computation in-house over `dflib`/`dfConverters`, with the compute backend set to WebGPU (WGSL compute shaders) where the platform provides it and a WASM fallback otherwise. Image pre-processing currently using tfjs (`SketchPop`, `CamPop`) moves to Canvas/`dfConverters`. Every step (data generation, forward pass, weight update, epoch, evaluation) is instrumented with timing so the demo shows the computational cost/time budget, not just the result.
- Replace the SheetJS `xlsx` package with the in-house `xlsxReader`.
- Make design export/import robust: serialise node schemas, re-initialise nodes in dependency order, and preserve user choices (join keys, renames) across save/load.
- Complete the manual (serverless) file-exchange bridge: downloads are tagged by id; uploaded files are identified by filename/id and routed to the requesting node without the user choosing a target.
- Harden the optional login+proxy path (JWT signature verification for the exec proxy, SSRF allow-listing, removal of committed secrets/hardcoded paths).
- Make the whole codebase TypeScript-first (strict mode) — app, node classes,
  stores and companion libraries — and add appropriate automated test suites
  (unit + component) with coverage of the data engine and the import/export path.
- Add a modern agentic interface: a chat assistant (next to the workbench, or its own screen on mobile) on an OpenAI-compatible endpoint that reads the node graph, recommends datasets and operations (joins, renames), and populates/edits the input nodes through the validated node paths. Access is tiered (default user → local model; authenticated → remote models, via `config.ini`); writes apply directly by default with an "advanced" review mode and a revert/modify history.
- Keep JSON export/import of the entire design as a first-class, lossless capability.

Out of scope: rewriting the PHP proxy as a first-class service; changing the
data-science curriculum content; native desktop packaging; performance tuning
beyond what removing heavy dependencies gives for free.

## Capabilities

### New Capabilities
- `app-shell`: SPA shell — build tooling, routing, layout, theming, i18n and responsive behaviour on the Vue 3 + Vite + Vuestic stack.
- `node-graph-editor`: the visual pipeline canvas — nodes, edges, interactive edge creation, selection and gestures, built on `dataPipes`.
- `data-engine`: dataframe and value operations and node-to-node schema (column/type) propagation, built on `dflib` + `dfConverters`.
- `visualization`: chart, table and map nodes (ECharts for charts, Leaflet for raster-tile maps) with image export, and config-driven, i18n'd tile templates.
- `ml-lab`: ML teaching demonstrations (kNN, regression, k-means, small shape classifier) implemented without TensorFlow, with per-step timing to show computational cost/time budget, on a WebGPU backend with a WASM fallback.
- `dataset-io`: loading datasets from open-data URLs and Excel, live WebSocket streams, including the CORS strategy (direct fetch, login proxy, manual download/upload bridge).
- `design-exchange`: saving and loading a complete design (flow + node configs + store data + story) with deterministic, dependency-ordered node re-initialisation.
- `agent-assistant`: a chat assistant on an OpenAI-compatible endpoint that reads the node graph, recommends datasets/operations, and populates/edits the input nodes (direct write by default; an "advanced" review mode and revert/modify history).
- `typescript-quality`: strict TypeScript across app and companion libraries, plus a runnable automated test suite (unit + component) covering the data engine and design exchange.
- `mobile-shell`: Capacitor packaging of the web app for Android/iOS.

### Modified Capabilities
<!-- None: this is a greenfield planning project with no pre-existing specs. -->

## Impact

- Frontend app (datencafe): build config (`vue.config.js` -> Vite), all views and components, node classes under `src/classes`, stores under `src/services`.
- Dependencies removed: `@ionic/vue`, `@ionic/vue-router`, `cytoscape`, `cytoscape-edgehandles`, `danfojs`, `plotly.js-dist-min`, `xlsx` (runtime), `@tensorflow/tfjs` + `@tensorflow/tfjs-node`; build tooling `@vue/cli-*` -> `vite` + `@vitejs/plugin-vue`.
- Dependencies added: `vuestic-ui`, `vite`, `echarts` (or `vue-echarts`), in-house `dflib`, `dfConverters`, `xlsxReader`, `dataPipes`.
- Server side: `server/` and `public/php/` proxy scripts (JWT, SSRF, secrets).
- Companion repos: `dflib`, `dfConverters`, `xlsxReader`, `dataPipes` may need small API additions (e.g. `dflib` outer/right join, dtype inference) to reach parity with current danfojs usage.
- Reference-only repos (not modified here): `mpyctlapp` (stack reference), `klimaDashboard` (chart/map tile template reference), `rag_demo` / `ragExample` / `riski` (OpenAI-compatible chat + tool patterns).
