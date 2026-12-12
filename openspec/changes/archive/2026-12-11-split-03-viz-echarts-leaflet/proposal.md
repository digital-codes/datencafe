# Proposal

## Why

Phase 03 of the datencafe modernization (see `docs/change-breakdown.md`;
depends on phases 01–02). Charts render through Plotly (`plotly.js-dist-min`,
~1 MB of the bundle, direct dep since the phase-02 danfojs removal) whose
bundles are heavyweight and whose mobile-WebView export path is fragile, and
the map node (`PointMap`) uses Plotly `scattermapbox`. The owner decided for
Apache ECharts (canvas renderer) for charts and Leaflet for raster-tile maps,
following the `klimaDashboard` reference pattern: visualisation tiles defined
by declarative config + translations, not bespoke per-render code. This also
removes the Plotly dependency entirely (phase 03's dependency target in the
umbrella design D10/D12).

## What Changes

- **BREAKING** Replace Plotly with ECharts (canvas renderer) in the chart
  nodes: LinePlot, BarPlot, ScatterPlot, HistoPlot (line/bar/scatter/histogram
  parity), using a shared, thin ECharts adapter so all four render through one
  code path.
- **BREAKING** Replace Plotly `scattermapbox` with **Leaflet** + raster tile
  layers in `PointMap` (points, lines and polygons from GeoJSON over a
  configurable tile source: public tiles, or the tile proxy when logged in),
  keeping proj4 pre-projection of EPSG:25832 GeoJSON.
- Chart image export switches from `Plotly.toImage` to the ECharts
  `getDataURL()` path; map export composites base tiles + overlay client-side.
- `TablePlot` keeps a plain HTML table (no chart library) with an empty state.
- Introduce the declarative **tile configuration** pattern (per-tile config +
  i18n text, klimaDashboard-style) and light/dark themed chart options.
- Remove `plotly.js-dist-min` from dependencies; add pinned `echarts`,
  `leaflet` (+ `@types/leaflet` already present as devDep).
- The `html2canvas`-based whole-page PNG/PDF export flows are unchanged this
  phase (owner accepted the current behaviour and delayed formatting polish:
  node-pane-only PNG, unstyled PDF) — noted in `docs/phase-01-notes.md`.

Out of scope: danfojs plotting demos are gone since phase 02 (no `.plot()`
calls exist); the graph editor (phase 04), ML lab (06), design exchange (07).
Pixel-perfect export formatting of the whole-page flows.

## Capabilities

### New Capabilities
- `visualization`: chart/table/map tiles on ECharts/Leaflet with client-side
  image export, declarative tile configs and theme support.

### Modified Capabilities
<!-- None. -->

## Impact

- **datencafe** `src/classes/{LinePlot,BarPlot,ScatterPlot,HistoPlot}.ts`
  (render through the shared ECharts adapter), `src/classes/TablePlot.ts`
  (empty state polish), `src/classes/PointMap.ts` (Leaflet rewrite),
  `src/classes/DcNode.ts` (drop the `DcNode.Plotly` static/handle)
  `src/components/DanfoPlot.vue` (display container for the new renderers),
  `package.json` (echarts+leaflet in, plotly out).
- Bundle: `WorkFlow` chunk ~6.26 MB further shrinks with plotly out.
- Export flows: `html2canvas` stays for page-level PNG/PDF (delayed polish);
  per-tile exports move to ECharts `getDataURL()` / Leaflet compositing.
