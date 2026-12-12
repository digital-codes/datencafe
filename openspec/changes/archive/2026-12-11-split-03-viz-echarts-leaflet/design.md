# Design

## Context

Phase 02 put the data engine on dflib; `plotly.js-dist-min` 2.35.2 is now a
direct dep used by five plot classes and the export path
(`DcNode.Plotly.toImage`), `PointMap` renders Plotly `scattermapbox` with
OSM/BKG raster tiles via `tileProxy.php`, chroma-js colour scales and proj4
(EPSG:25832 → 4326). `DanfoPlot.vue` provides the display container with
per-node divs (`DFPLOT-<id>` prefix). The `klimaDashboard` reference
(`analysis/klimaDashboard`) shows the config+locales tile pattern and ECharts
usage. Owner verification flagged the export flows: PNG covers the node pane
only, PDF covers all panes with poor formatting — both intentionally delayed.

## Goals / Non-Goals

**Goals:**
- One rendering path for line/bar/scatter/histogram through ECharts (canvas),
  image export via `getDataURL()`.
- Leaflet for the map node with raster tiles + GeoJSON overlay + client-side
  composite export.
- Declarative per-tile configuration (chart options + i18n labels) and
  light/dark themed chart options.
- Plotly removed from dependencies.

**Non-Goals:**
- Whole-page PNG/PDF formatting improvements (delayed by owner; `html2canvas`
  flows untouched).
- Editor/graph changes (phase 04), ML (06), design exchange (07).

## Decisions

- **D1 Migration order**: (1) static ECharts adapter `src/services/echarts.ts`
  (init/dispose/option-building/theming on the canvas renderer) + per-tile
  config files; (2) chart nodes switched one by one (LinePlot → BarPlot →
  ScatterPlot → HistoPlot) with render/resize/dispose equivalents of today's
  Plotly flow (`updated()` → `draw()`, `DFPLOT-<id>` div retained);
  (3) `TablePlot` empty-state polish; (4) `PointMap` Leaflet rewrite;
  (5) export paths (charts via `getDataURL()`, map via canvas compositing);
  (6) dependency swap + bundle-size record.
- **D2 Shared adapter, config-driven tiles**: `DcNode.Plotly` static handle is
  dropped; nodes receive a `ChartHandle` from the adapter (init/setOption/
  resize/getDataURL/dispose). Each plot node carries a config JSON
  (`src/assets/charts/<tile>.json`-style, klimaDashboard pattern) holding
  series mappings and i18n keys so a new tile is configuration. Chart colour
  and text styles come from the `--dc-*` theme tokens; dark mode re-applies
  options on theme change.
- **D3 ECharts specifics**: canvas renderer forced (`renderer: 'canvas'`);
  series types line/bar/scatter; histogram rendered as bar with binned data
  (per HistoPlot parity: bin count logic preserved from the current danfojs-
  style binning); axes/categories mapped from the dflib DataFrame columns via
  the same column-selection config as today.
- **D4 Leaflet map**: `PointMap` keeps proj4 reprojection and chroma scales;
  tile templates become config (OSM + BKG sources today, `tileProxy.php`
  path when logged in — proxy hardening stays phase 05); GeoJSON overlays via
  Leaflet geojson layer; export composites base tiles + overlay into one
  canvas (Leaflet keeps panes accessible; draw tiles + vector layer via a
  leaflet-image-style compositing route implemented in-repo, no new dep).
- **D5 Export paths**: per-chart PNG = `handle.getDataURL({type:'png',
  pixelRatio: 2})` → download link (replacing Plotly.toImage return shape so
  node flows stay identical). Map PNG = compositing helper returning a
  dataURL. Whole-page html2canvas flows unchanged (delayed polish per owner).
- **D6 Dependency swap**: `- plotly.js-dist-min`, `+ echarts` (pinned),
  `+ leaflet` (pinned; `@types/leaflet` devDep exists). Bundle record before/
  after in `docs/phase-01-notes.md`.

## Risks / Trade-offs

- Visual parity: Plotly defaults differ from ECharts defaults (margins, hover,
  legends); parity bar is functional (same chart tells the same story),
  pixel-exactness is not promised — owner informed.
- Chart-config refactor touches every plot node; keep the node config/provider
  contract unchanged so design exchange (07) is unaffected.
- Leaflet compositing of tiled maps can miss cross-origin-restricted tiles if
  a tile server blocks canvas access — public OSM/BKG templates okay; proxy
  path stays same-origin.
- Histogram binning edge cases (empty input, single value) need explicit
  scenarios in tests.
