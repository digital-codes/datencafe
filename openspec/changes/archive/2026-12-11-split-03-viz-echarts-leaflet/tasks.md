# Tasks

> Phase 03 of `datencafe-modernization` (see `docs/change-breakdown.md`; hand-over notes in `docs/phase-01-notes.md`).
> Adds capability `visualization`. Work happens on the local fork `~/repos/datencafe`
> (commit-only; never push `origin`). Owner has delayed whole-page PNG/PDF
> formatting polish — do not pick those up here beyond keeping the flows working.

## 1. Adapter and tile configuration (~/repos/datencafe/src/services, src/assets)

- [x] 1.1 In `datencafe/src/services/echarts.ts` (new): thin ECharts singleton adapter — `chart(el)` returning a `ChartHandle` (setOption/resize/getDataURL/dispose) with forced canvas renderer and theme-aware defaults from `--dc-*` tokens
- [x] 1.2 In `datencafe/src/assets/charts/`: per-tile chart configs (line/bar/scatter/histogram) with series mappings and i18n label keys (klimaDashboard pattern); light/dark theme option presets
- [x] 1.3 In `datencafe/src/services/mapTiles.ts` (new): leaflet tile template config (OSM + BKG sources incl. attribution, proxy path handling) + map export compositing helper (tiles + overlay → dataURL)

## 2. Chart nodes (~/repos/datencafe/src/classes)

- [x] 2.1 In `datencafe/src/classes/LinePlot.ts`: render via the adapter (line series from dflib columns incl. the float32 `apply(formatFloat)` formatting), resize/dispose lifecycle on the `DFPLOT-<id>` div
- [x] 2.2 In `datencafe/src/classes/BarPlot.ts`: bar series render via the adapter (stacked option parity)
- [x] 2.3 In `datencafe/src/classes/ScatterPlot.ts`: scatter series via the adapter
- [x] 2.4 In `datencafe/src/classes/HistoPlot.ts`: histogram as binned bar series (preserve the current binning logic, incl. empty/single-value edge cases)
- [x] 2.5 In `datencafe/src/classes/TablePlot.ts`: keep the plain HTML table via dflib `toArray(true)`; add an explicit empty state for nodes without data
- [x] 2.6 In `datencafe/src/classes/DcNode.ts`: remove the `DcNode.Plotly` static handle and plotly import once no node uses it

## 3. Map node (~/repos/datencafe/src/classes)

- [x] 3.1 In `datencafe/src/classes/PointMap.ts`: rewrite on Leaflet — raster tile base from the template config, GeoJSON points/lines/polygons overlay, chroma colour scales and proj4 EPSG:25832→4326 preserved
- [x] 3.2 In `datencafe/src/classes/PointMap.ts`: keep the feature-truncation guard (1000 features) and proxy/non-proxy tile URL selection; map image export via the compositing helper

## 4. Export paths (~/repos/datencafe/src)

- [x] 4.1 In `datencafe/src/classes/{LinePlot,BarPlot,ScatterPlot,HistoPlot}.ts`: chart PNG export via `ChartHandle.getDataURL({type:'png', pixelRatio:2})` returning the same shape the node flows expect (replaces `DcNode.Plotly.toImage`)
- [x] 4.2 In `datencafe/src/components/DanfoPlot.vue`: adjust the display container for the new renderer lifecycle (no danfojs-era assumptions), keep the per-node `DFPLOT-<id>` divs

## 5. Dependencies, theme and verification (~/repos/datencafe)

- [x] 5.1 In `datencafe/package.json`: add pinned `echarts` + `leaflet` (devDeps `@types/leaflet` stays), remove `plotly.js-dist-min`; drop the vitest plotly stub accordingly
- [x] 5.2 In `datencafe/src`: strict typecheck zero errors and vitest suite green (add adapter unit tests: option building incl. empty-data edge cases, histogram binning, theme presets)
- [x] 5.3 In `datencafe`: headless-verified smoke — create a chart node with data on the dev/native build and confirm render + PNG export (drive.mjs pattern from phase 01)
- [x] 5.4 In `datencafe/README.md`: update framework/libraries section (ECharts/Leaflet, Plotly removed); in `docs/phase-01-notes.md`: record bundle size before/after
