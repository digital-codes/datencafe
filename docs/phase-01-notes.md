# Phase 01 notes — recommendations for later phases

Outcomes and hand-over notes from applying `split-01-shell-and-mobile`
(Vue CLI→Vite, Ionic→Vuestic, strict TS + vitest, Capacitor 4→8, xlsx→xlsxReader).
Read this before writing the next phase's artifacts; the items are grouped by
the phase that should pick them up.

## Phase 02 — data engine (danfojs → dfLib/dfConverters)

- **Last SheetJS trace dies here.** When danfojs is removed, also delete:
  - the `overrides` block in `datencafe/package.json`
  - `datencafe/vendor/xlsx-0.19.3.tgz` (kept only as danfojs's transitive dep)
  - after that, `package.json` contains no `xlsx` reference at all and the
    `app-shell` "Dependency minimisation" spec scenario becomes fully
    reviewable (cytoscape goes in phase 04).
- **danfojs plumbing to delete together with it** (added by phase 01, danfojs-specific):
  - the two `danfojs/dist/...` aliases in `datencafe/vite.config.ts`
  - `datencafe/src/types/danfojs-deep.d.ts` (ambient shims for danfojs deep imports)
  - if any deep-import code style remains (`danfojs/dist/danfojs-browser/src`),
    replace with plain `danfojs` imports before removing.
- **Testability was blocked by danfojs, not by the runner:** danfojs eagerly
  imports plotly, whose worker bootstrap crashes jsdom at import; vitest
  cannot intercept it (externalized CJS). The old `dftest.js` scratch was
  never executed by jest and was deleted for this reason. **Write the
  data-engine unit tests against dfLib directly in this phase** (clean TS, no
  heavy deps) — the `typescript-quality` spec's "Automated unit tests"
  requirement becomes enforceable here, including CI.
- **dtype parity:** SheetJS parsed cell values to numbers; xlsxReader returns
  strings from XML and `LoadExcel.ts` coerces number-looking strings at the
  port site (see `loadXls`). When dfLib takes over the data engine, port the
  same coercion rules (or better: into xlsxReader itself) so existing flows
  don't silently end up with string dtypes.
- Bundle weight guard: the `WorkFlow` chunk is ~7.9 MB (2.3 MB gzip), mostly
  danfojs + tfjs + plotly. Use it as the regression metric while swapping.

## Phase 03 — visualization (Plotly → ECharts)

- Plotly arrives today only through danfojs (`DanfoPlot.vue`, class plots) and
  `@types/plotly.js-dist-min` in devDeps; phase 02 already removes the danfojs
  path. Clean up remaining `@types/plotly.js-dist-min` and any plotly re-exports here.
- Canvas export for the PDF flow currently goes through `html2canvas` — it was
  a latent (undeclared) dependency until phase 01; keep it declared or replace
  it with ECharts canvas export.

## Phase 04 — graph editor (cytoscape → dataPipes)

- cytoscape usage is concentrated in `WorkFlow.vue` (~3000 lines: canvas,
  edgehandles, context menus, custom popovers). `cyPosition` access is cast;
  `event.position || cyPosition` semantics matter for touch vs mouse.
- `cytoscape-context-menus` is imported as a **type only** (body comment
  documents alternatives); no package dependency exists — keep the
  `MenuOptions` type local until replaced by dataPipes.

## Phase 05 — dataset IO (CORS/bridge/proxy)

- After phase 01, **Excel import no longer needs the sheet-level hacks**; this
  phase keeps: 3-step CORS strategy, the `datencafe-<nodeId>-<name>` upload
  bridge (upload side still a stub), WebSocket source docs, proxy hardening.
- `xlsxreader` returns worksheet names via `getWorksheetNames(buf)` and reads a
  sheet by name via `readWorksheetByName(buf, name)` (header row = row 0, cells
  are XML strings, gaps padded with null). If other loaders (LoadJson/LoadCsv)
  need richer parsing, extend **xlsxReader itself**, not the call sites.

## Companion-library consumption (applies from phase 02 on)

- This machine's npm **refuses remote (non-registry) tarballs** (`EALLOWREMOTE`
  — danfojs hard-pins xlsx to the SheetJS CDN). Libraries are therefore
  consumed as **vendored, version-pinned tarballs**:
  1. in the companion repo: `npm install && npm run build`
  2. `npm pack` → move the tarball into `datencafe/vendor/`
  3. dependency `file:vendor/<lib>-<version>.tgz` in `datencafe/package.json`
- Tarballs are committed (gitignore has `vendor/*` with explicit exceptions —
  add one per new tarball). `npm ci` in CI works for that reason.
- `xlsxreader` commit precedent: `vendor/xlsxreader-0.1.0.tgz`.

## Theme / CSS debt (any earlier phase, low priority)

- `datencafe/src/theme/legacy-ion.css` maps `--ion-*` names onto the new
  `--dc-*` tokens so old component CSS renders unchanged. When touching a
  component, rename its `--ion-*`/`--dc-*` mix to pure `--dc-*` and, once the
  last usage is gone, delete `legacy-ion.css`.
- `src/assets/print/copy.html` embeds a full minified Ionic runtime snapshot
  (historic artifact, ~1.5k lines inline CSS). It is not runtime code; remove
  or move to docs during the design-exchange/print work (phase 07).
- Theme switching: dark mode = `body.dark` class + Vuestic
  `applyPreset('dark'|'light')` via `src/services/theme.ts`; Vuestic color
  presets live in `src/main.ts` (createVuestic config). Keep both in sync when
  adding colors.

## Phase 01 leftovers / mobile

- Task 3.3 (device verification: file-pick import, glyph rendering, lifecycle)
  is the only open item — do it before archiving phase 01.
- `appId` is now `digital.codes.datencafe`; never change it after a release
  (Play Store upgrade path).
- Native projects are fresh Capacitor 8 templates (no custom icons/splash yet);
  Android needs the SDK, iOS needs Xcode/cocoapods to build.
- Capacitor plugins (`@capacitor/app|haptics|keyboard|status-bar`) are declared
  but not yet imported in src — wire them in successive phases as needed.

## Known follow-ups (owner-reported after phase 01 testing)

- **NodeSel hover tooltip still visually covers thumb + checkbox** (opaque
  overlay, `pointer-events: none` only fixed the click-stealing). It works and
  is clickable now (verified end-to-end in headless Chromium: checkbox → node
  created), but the overlay look is ugly. Fix later: render the tooltip
  non-covering — e.g. a Vuestic `va-tooltip` (anchored), a `title` attribute
  fallback, or a sheet-style info row under the hovered entry — in the graph
  editor phase (04) or as part of the Vuestic polish pass. Do NOT revert to
  click-blocking CSS.
- Positive confirmation from the same session: the **RandomGenerator node can
  be configured via popover and its output renders in the line chart** — the
  data pipeline path (node config popover → store → Plot component) works on
  the migrated stack.

## Phase 02 outcomes (data engine on dflib)

- Bundle-size record: `WorkFlow` chunk went **~7.88 MB → 6.26 MB** after the
  danfojs swap; tfjs remains for the cam/sketch + conversion boundary and
  Plotly (now a direct pinned dep, 2.35.2) until phases 03/06 remove them —
  expect further drops there.
- Companion repos got branches `split-02-data-engine` (dfLib v0.2.0 with
  Series/concat/dropNa/stats/multi-key-join + tests; dfConverters v0.2.3 with
  fromTensor fix, single-scale image conversion, resize/normalize helpers,
  dflib as peer+dev dep). Reminder: publish/refresh these tarballs whenever
  the branches change (`npm run build && npm pack` → drop into
  `datencafe/vendor/`, bump the pin).
- **9.3 (RandomGenerator → line chart on the dflib stack) still needs the
  owner's manual dev-server check** — headless verification covered node
  creation and the store pipeline, not the interactive chart flow.
- Plotly is now a direct dependency (2.35.2, was transitive via danfojs) —
  phase 03 must remove it together with the ECharts swap.
- @tensorflow/tfjs is pinned directly (4.22) — phase 06 removes it entirely.
- **Owner verification of the dflib stack (split-02)**: RandomGenerator config
  popover → line chart flow works ("mostly verified"). Export observations —
  both accepted for now, improvements deliberately delayed:
  - PNG export covers the node pane only, not the charts.
  - PDF export includes all panes, but formatting needs improvement.
  Pick both up in the visualization phase (03, which owns Plotly→ECharts with
  canvas export) or a later polish pass; revisit `html2canvas` usage there.

## Phase 03 outcomes (visualization on ECharts/Leaflet)

- Bundle-size record: the `WorkFlow` chunk went **6,255.6 kB (1.83 MB gzip) →
  1,903.1 kB (536.7 kB gzip)** after the Plotly→ECharts swap (echarts 6.1.0
  via modular `echarts/core` imports + leaflet 1.9.4). `dist/assets` total
  went 21.11 MB → 17.32 MB (tfjs remains for phases 03+ conversion boundary;
  expect further drops when phase 06 removes it).
- `echarts` 6 notes: the canvas renderer forces `renderer:'canvas'` at init;
  `grid.containLabel` needs `use(LegacyGridContainLabel)` from
  `echarts/features` (v6 moved it behind a feature flag — registered in the
  adapter); `echarts/core` does not export `SeriesOption`, use the per-chart
  option types from `echarts/charts`.
- Runtime follow-ups recorded for later phases:
  - Plotly's regression scatter had error bars (residuals) — dropped in the
    ECharts migration (functional parity: scatter + trend line + equation in
    the title subtext). Pick up again if a dedicated need appears.
  - KMeans centroid markers use the ECharts `diamond` symbol (no built-in
    `cross`); visually equivalent for teaching purposes.
  - Histogram binning now reproduces Plotly's auto-bin with
    Freedman–Diaconis (Sturges fallback, empty → empty chart, single value →
    one bin) in the adapter; tests cover the edge cases.
  - The dead `import Popover from "@/components/popovers/PopOver.vue`
    (file never existed, pre-split-01) hid in the `*.vue` wildcard shim and
    only broke `vite` dev dependency pre-bundling — removed in split-03.
    `vue-tsc` does not catch missing `.vue` files; keep that in mind.
  - Whole-page PNG/PDF export polish remains delayed per owner (html2canvas
    flows untouched; per-tile exports moved to ECharts `getDataURL` and the
    in-repo Leaflet compositing helper).
  - Headless smoke (drive.mjs pattern, chromium + chrome-remote-interface):
    design-JSON flow upload → randomgen → lineplot ECharts canvas render →
    PDF/doc-flow PNG export. CDP quirks on this machine: CRI 0.33 generated
    wrappers fail against current Chrome (use raw `client.send`), and
    `DOM.setFileInputFiles` delivers 0-byte files — inject the design as an
    in-page `File` via `DataTransfer` instead (identical handler path).
- **Web bundle for deployment (rebuild after every phase):** untracked
  `datencafe-web-dist.zip` at the fork root, zip of a top-level `dist/`
  (`cd ~/repos/datencafe && npm run build && rm -f datencafe-web-dist.zip &&
  zip -qr datencafe-web-dist.zip dist`). After split-03: **16.78 MB zipped /
  23.30 MB unfolded, 1001 files** (split-02 bundle was 17.87 MB / 27.09 MB),
  contains `router.php` (php -S SPA deep links), all `php/` proxies
  (`tileProxy.php`, `corsProxy*`) and the built assets (WorkFlow chunk
  1,903 kB, no plotly inside). Next steps for the owner: test that bundle on
  the real Apache host (proxy JWT path + tile proxy) and on the mobile
  WebView; regenerate the zip after later phases (phase 06 tfjs removal will
  shrink it further).
- **Owner verification round 1 (DatenCafe_check1.pdf + feedback)** — fixed in
  split-03 follow-ups, verified headless (randomgen 2 numeric + 1 text flow):
  - *Advanced charts showed chart but no data* (k-means "y = NaNx + NaN",
    empty histogram on TCOL1): defaults select the last column; with a text
    column the numeric-only charts rendered NaN/empty every cycle. Fixed via
    `pickNumericCol` fallback in HistoPlot/LinRegress/KmeansCluster (keeps
    x/y on different numeric columns; stale -1/out-of-range selections
    clamped). All four chart shapes now update per generator cycle.
  - *`Uncaught (in promise): Column "undefined" does not exist`*: draws ran
    with empty/stale selections; async handler throws became unhandled
    rejections and froze that chart's redraw forever. Fixed with draw guards
    (no data / <2 columns → skip silently) in all chart nodes.
  - *Map markers hardly visible*: geojson `style` overrode the point
    markers (Leaflet applies it to pointToLayer results too) with a 0.1-alpha
    stroke. Points now render red core + white ring (own style), lines and
    polygons opaque stroke + 0.15 alpha fill.
  - Verified: map overlay updates when a connected source re-emits
    (providers.update + updated() re-run), and the composited PNG export now
    contains the vector overlay (red/white pixel check).
  - Headless note: `PointMap.consent=true` + consent unset makes `initFlow`
    alert() (DSGVO) — fine interactively, but sets `userstore.consent=true`
    before flow upload in any headless driver.
- **Owner verification round 2** (pdf roundtrip + config) — fixed in
  split-03 follow-ups:
  - *After pdf view/print the design did not recover* (display empty, nodes
    existed): the pdf flow routes to PrintPage, which unmounted WorkPage and
    dropped the component-local node list. Fixed with `<keep-alive
    include="WorkPage">` around the App.vue router view — the workspace
    survives the pdf round-trip, charts keep live-updating while on /print.
    (Cytoscape-agnostic: route level only, stays valid for the dataPipes
    migration.) Verified headless: /work → /print → back with all charts
    intact.
  - *Config popovers stuck on initialisation values / could not change
    columns*: CfgValue/CfgSelect/CfgMixed popovers mount once inside their
    always-rendered dropdowns and snapshot options in onMounted. Fixed with
    remount keys (`:key`) bumped per open in WorkFlow — currents and choice
    lists now always come from the node's live config.
  - *Visualisation nodes now show nothing before being configured*
    (`charts.common.unconfigured` placeholder); a configuration loaded from
    the store activates the node immediately (`configured` flag set in
    initFlow when stored options exist), and the specs-driven config rebuild
    preserves stored currents (`DcNode.restoreCurrents`) so exported designs
    render their saved column choices instead of defaults.
  - Advanced-chart fallbacks now persist into the node config selections
    (popover + axis labels show the actually rendered columns).
- **Owner verification round 3** (pane widths + config checking) — fixed:
  - *Chart wider than its container* (horizontal scrollbar, clipped x-axis
    labels): `.dfchart/.dfmap/.dftable` now size to the display pane
    (`width: 100%`, `box-sizing: border-box`, pane `overflow-x: hidden`)
    instead of the old `38vw`/`85vw` viewport widths. Verified headless:
    chart box = pane = canvas width, no horizontal overflow.
  - **Config verification methodology (owner request): assert on the option
    payload ECharts receives, not on rendered pixels.** The adapter exposes
    `lastChartOption(el)` (raw pre-theme option) and `chartInstance(el)`;
    `tests/chartOption.test.ts` feeds store data to LinePlot/HistoPlot and
    asserts xAxis name/data, series names/types and the float32 formatting
    after `configure()`. This surfaced and fixed a real bug:
    `DcNode.restoreCurrents` now takes the **stored options captured before
    the specs-driven rebuild** — previously it compared the rebuilt array
    against itself so imported column choices were silently reset to
    defaults.
- **Owner verification round 4** (histogram ticks + axis name clipping) —
  fixed:
  - *Histogram x ticks were long bin ranges ("not separable")*: ticks are now
    the short bin **midpoints**; the full `[from, to)` range moved into the
    tooltip (series datum carries `[mid, count, range]`, tooltip shows
    "range: count"); `barCategoryGap` 10% so bars stay separable.
  - *Right x-axis label still clipped*: chart x-axis names are now
    middle-anchored (`nameLocation: 'middle'` + nameGap) inside every chart
    node, plus `axisLabel.hideOverlap` — the name can no longer poke past the
    canvas edge. Asserted in the option-level tests.
  - Verified headless with 4 numeric randomgen outputs: histogram redraws
    deterministically per x-column selection (COL2→COL3→COL2 → identical
    canvas checksum for identical config).

- **Owner verification round 5** (config changes not accepted after first
  configure) — root cause found with a trusted-click DOM probe:
  - The config popovers are Vuestic `VaDropdown`s; the `VaSelect` option
    menu teleports to `<body>`, so **clicking an option counted as an
    outside click and silently closed the config popover** with
    `role: "backdrop"` — `configNode` then skipped `configure()` and the
    node kept its previous currents (reopening showed the stale value).
    Classic after-instantiation-configure works / later ones die pattern.
  - Fix: `:close-on-click-outside="false"` on all three config dropdowns;
    the "Schliessen" button is now the reliable apply path.
  - Regression net: `tests/mixedPopover.test.ts` asserts select→vals→close
    payload flow; the eventBus chain (close payload → configure → currents)
    is covered by the headless probe and the option-payload tests.

- **Owner verification round 6** (config updated, chart unchanged) — final
  piece of the select chain: **Vuestic VaSelect emits the whole
  `{ text: "COL3", value: "COL3" }` option object as the model value** (the
  saved config's `current` was an object, visible in the owner's design
  export). Every downstream reader expected scalars, so `findIndex`
  missed and draws silently fell back to the last column (identical chart
  for any selection). Fixed by normalizing at every config boundary:
  popovers (`CfgMixed`/`CfgSelect` emit scalars), node `configure()`
  (`normConfigValue` from DcNode), and `restoreCurrents` (older saved
  designs with object currents are migrated on import). Regression test
  feeds the exact `[{ text: 'COL3', value: 'COL3' }]` payload and asserts
  the option axes/data follow + the stored current becomes a plain scalar.

## Phase 03 hand-over → next session: `split-04-graph-datapipes`

split-03 (`split-03-viz-echarts-leaflet`, 17/17 tasks) is **code-complete on
the fork** (`~/repos/datencafe`, commits 11075b8…e627f6f…1bdc404, nothing
pushed) and owner-verified across six test rounds. First steps next session:

1. **Archive split-03** (`openspec archive split-03-viz-echarts-leaflet`,
   owner decides) — design notes stay in this file; the owner may still run
   a final manual pass per round below.
2. **Owner still pending from phase 03**: device check (`apps`) of the
   rebuilt web bundle on the real Apache host + mobile WebView; line/kmeans
   "owner's proven flow" re-test with the final fixes.

### What phase 03 delivered (context for 04)
- ECharts adapter `src/services/echarts.ts` (per-element handles, canvas,
  `--dc-*` theming, `lastChartOption`/`chartInstance` for option-level tests),
  tile configs `src/assets/charts/*.json`;
- Leaflet `PointMap` + `src/services/mapTiles.ts` (proxy path preserved);
- plain-HTML TablePlot with empty state; per-chart PNG via `getDataURL`;
- workspace keep-alive across the print route; config popovers remount per
  open and keep open over teleported select menus; Vuestic
  `{text,value}` select payloads normalized at every config boundary
  (`DcNode.normConfigValue`); viz nodes render nothing until configured;
  stored configs activate on flow import (`DcNode.restoreCurrents`).

### Phase 04 scope (umbrella capability `node-graph-editor`)
`cytoscape + cytoscape-edgehandles → dataPipes`, wrapped in a
**`PipelineCanvas`** component; edge drag-creation + hit-testing is an
explicit **spike** (riskiest phase, may fail without blocking 05+).

- Spec: `openspec/changes/datencafe-modernization/specs/node-graph-editor/spec.md`
  (canvas rendering, interactive edge creation with port compatibility,
  node lifecycle sync, data-value inspection (preview/download from node),
  deterministic graph serialisation round-trip).
- Design decision D2 (umbrella): node/edge authoring logic moves into
  `PipelineCanvas`; dataPipes "needs additions for port-aware connecting and
  hit-testing".

### dataPipes status (state before the spike)
- Fork `~/repos/dataPipes`, branch `main`, v0.1.0, single 490-line canvas
  class (`src/DataPipes.ts`): add/removeNode/addEdge/removeEdge, styles,
  zoom/pan/center/reset, one result callback (string = CustomEvent name).
  Missing for datencafe: **ports** (in/out with occupied-check), **drag
  edge-creation** (edgehandles equivalent), **edge hit-testing/deletion**,
  node **icons** + datencafe styles, **JSON round-trip** incl. positions,
  **fit-to-content**, node **select/move events**, delete-edge UX,
  `NODEANIMATE`-style node animation (shape flicker today).
- Extension approach per the working model: extend the **dataPipes repo**
  (own vitest suite — see `test/DataPipes.test.ts`), bump its version,
  `npm run build && npm pack` → `datencafe/vendor/datapipes-<v>.tgz` →
  `file:` dependency (recipe above in this file).

### Cytoscape inventory to migrate (WorkFlow.vue, on fork @ split-03)
- The cytoscape integration is concentrated in `src/components/WorkFlow.vue`:
  imports (4–15), `edgeOptions` (416), canvas init + `fit`/`edgehandles`
  (477–485), node add position + element defs (~1389–1545), `ehcomplete` →
  port selection → `msgOn(UPD-<id>)` (561–572 wiring; keep semantics!), ctx
  menu actions options (~626–660, incl. "connect"/"upload"/remove),
  `removeNode` + gen stop (1382–1408), flow json load/import
  (`initFlow` 1622–1630 uses `cy.value.json()`), print export `fit` +
  `cy.value.png` (810–812, htmlDocs), resize subscription (985–989),
  NODEANIMATE shape animation (991–1005), zoom controls (1476+).
- Types (`cyPosition` casts; `event.position || cyPosition` touch/mouse
  semantics) — phase-01 notes above.
- `cytoscape-context-menus` is type-only (no dep) — replace ctx menu with a
  Vuestic popover anchored to the chosen node (pattern: the config popovers
  from split-03, which already drive the node-config chain).

### Contracts from split-03 that phase 04 must keep
- `WorkPage` is **keep-alive'd** (print round-trip) — PipelineCanvas lives
  inside WorkFlow and must survive deactivate/reactivate (canvas resize on
  activate).
- Node lifecycle contract: `nodeFactory` → display nodes `emit("addViz")`,
  `configNode(instance)` → openCfg* popovers (remount keys),
  `instance.configured` gate + `DcNode.restoreCurrents` on import
  (initFlow sets `configured` when stored options exist),
  generators auto-`run()` when stored config says so.
- Signals/subscriber chain unchanged: `UPD-<id>` emit on data update,
  `msgOn` from edge creation, `NODEANIMATE` id.
- Export flow (`htmlDocs`) needs a raster of the graph (former
  `cy.value.png()`) — PipelineCanvas should expose a PNG/export or the
  print flow falls back to html2canvas of the canvas element.
- Design JSON `flow` (cytoscape `elements` shape) is phase 07's contract —
  phase 04 may introduce the new serialisation but should keep
  reading/writing the same shape until 07 (owner decision needed: strict
  break here vs compat shim).

### Suggested spike cut for the next session
1. Propose `split-04-graph-datapipes` (spec delta = umbrella
   node-graph-editor copied; tasks in small slices).
2. dataPipes spike ticket: ports + drag-connect + edge hit-test + JSON
   round-trip + events, with its own vitest suite green first.
3. `PipelineCanvas` in datencafe wrapping it; migrate WorkFlow piece by
   piece (keep `nodeFactory`/`msgOn`/providers contract).
4. Headless verification recipe from split-03 (`design-*.json` flow upload
   via `DataTransfer`, drive.ts pattern in `/tmp/opencode/*` conceptually —
   note the probe files are scratch, re-piece from the phase notes).

### Fallback (owner-agreed in breakdown)
If the dataPipes spike fails (canvas edge- UX too immature), phase 04 stops
without blocking 05+; cytoscape remains and the graph-editor capability
stays open.

## Phase 04 outcomes (graph editor on dataPipes)

- Bundle-size record: the `WorkFlow` chunk went **1,903.1 kB (536.7 kB gzip) →
  1,462.6 kB (396.6 kB gzip)** after replacing cytoscape + cytoscape-edgehandles
  with dataPipes 0.2.0 behind `PipelineCanvas.vue` (vendored tarball,
  `file:` pin like the other companion libs).
- **The spike succeeded** — drag edge-creation, port occupancy/kind checks,
  long-press context acts, edge hit-testing/delete, deterministic JSON
  round-trip, fit-to-content and PNG export all landed in the dataPipes repo
  (branch `split-04-graph-editor`, vitest browser suite 38 tests, headless
  firefox via `headless: true` in its vitest config — this CI machine has no
  display).
- dataPipes callback vocabulary (single callback as before): `init`, `up`,
  `nodeSelect`, `nodeHold` (long-press ≥ 600 ms), `edgeHold`, `edgeTarget
  {from, to, freeInputs}`, `edgeCancel`, `edgeRemoved {edges}`,
  `edgeRejected {reason, edge}`. Port occupancy is *derived from edges* in
  the library; datencafe keeps the compat `data.ports` map in a WorkFlow-side
  `portState` ref, seeded from imported edges and written back on export.
- Design-JSON `flow` compat shim lives in `src/services/pipelineGraph.ts`
  (pure functions, unit-tested in jsdom): reads old full cytoscape dumps,
  writes a deterministic `{elements: [...]}` subset (nodes/edges sorted by
  numeric id, coordinates rounded to 0.1). App design `version` stays "0.7"
  (schema decision + dependency-ordered init remain phase 07).
- WorkFlow.vue keeps node lifecycle only (nodeFactory, `msgOn`/`msgOff`,
  popovers, story/print); context menu is the existing Vuestic `CtxPopover`
  driven by pointer long-press (no more cytoscape taphold); `NODEANIMATE`
  is a star-shape flicker via `PipelineCanvas.animateNode`; RESIZE +
  keep-alive reactivation re-fit the canvas.
- Headless smoke (23 assertions, raw WebSocket CDP drive script): design
  upload → canvas nodes → generator cycle → ECharts render → long-press
  connect → drag edge creation → flow export round-trip (2 nodes + 1 edge,
  ports/sigs/positions preserved) → screenshot PNG → /print with embedded
  workflow raster → keep-alive back to /work with chart alive.
- Driver findings recorded for future phases: the app locale resolves to
  German in plain headless Chromium (ctx menu buttons are
  "Einstellen/Verbinden/Löschen"); design JSON `data` must be an **array**
  (PubStore items) — `{}` corrupts the store; `getBoundingClientRect` of the
  transformed canvas wrapper already contains pan/zoom (no extra translate).
- **Owner verification round 1 (device-facing feedback) — fixed in follow-up:**
  - *Zoom/pan did not work* — with cytoscape these were canvas gestures
    (wheel + background drag), not buttons. Added to dataPipes: wheel/trackpad
    zoom to cursor (incl. ctrl-wheel pinch gesture, clamped by
    `zoomLimits`), background drag-pan, two-background-pointer pinch zoom;
    node/edge grab keeps precedence; a release without movement still clears
    the selection like a click.
  - *Low-resolution node symbols* — dataPipes drew a DPR-1 canvas while
    cytoscape renders at devicePixelRatio. Canvas backing store is now
    devicePixelRatio-aware (capped 2) with CSS-pixel layout and
    DPR-independent hit-testing; the 288px widget thumbnails stay crisp.
  - *Work-pane raster too small in the PDF* — `png()` rasterized the whole
    raw 2000×2000 canvas with the graph as a tiny stamp. It now renders the
    graph bounding box (+ 30px margins/label space) into an offscreen canvas
    at high pixel scale (upscale small graphs up to 3x, honour `maxWidth`);
    the `docimg` 70% style then gets a properly framed raster.
  - *Fit button left too little margin* — `fitToContent` default padding is
    now 40px (only pins when scale is clamped, otherwise the margin is real).
- **Owner verification round 2 (four charts on one generator) — root cause
  found + fixed:** `msgOff(signal)` called mitt `off(type)`, and the type
  `UPD-<source>` is shared by every downstream node — dropping one edge
  detached the handlers of all sibling charts (only the re-connected one got
  updates afterwards; the still-connected line chart animated per cycle = the
  "active" flicker). Node classes now share `DcNode.listenSignal/
  unlistenSignal` (per-instance handler registry, `off(type, handler)`,
  idempotent msgOff); regression-tested in `tests/signalDetach.test.ts` and
  headless (edge drop → sibling keeps updating → reconnect resumes).
- dataPipes v0.2.1 (`vendor/datapipes-0.2.1.tgz`); headless smoke grew to
  35 assertions incl. the multi-chart edge-drop scenario.
- Bundle record update: `WorkFlow` chunk **1,460.5 kB (397.3 kB gzip)** after
  the fix round (web zip 16.64 MB / 1001 files).

## Phase 05 outcomes (dataset IO + proxy on the hardened stack)

- **Proxy hardening shipped:** `public/php/config.php.example` (committed) +
  git-ignored `config.php` carry all deployment values (paths, jti secret,
  allow-list); `/home/...` absolute paths are gone from every served
  `corsProxy*`/`tileProxy` file; `corsProxyExec.php` (unreferenced legacy
  endpoint) deleted; `jw.php`/`mkKey.php`/`mkPwd.php` moved to `tools/`
  (stdout-only key material — the old in-tree key writers are gone).
- **SSRF guard lives in `public/php/proxyGuard.php`** (verdict-returning,
  CLI-testable): http/https only, configurable host allow-list (default
  `["*"]` = public hosts), UNCONDITIONAL refusal of loopback/RFC1918/
  link-local/0/8/ULA/IPv4-mapped ranges incl. literal IPs and every DNS
  record; curl pinned to http/https, no redirects, timeouts; temp files in
  `sys_get_temp_dir()`. Matrix `php tools/proxyGuardTest.php` = 21/21
  (local php-curl absent → the live exec-endpoint curl matrix belongs to the
  deployment step; the guard logic itself is fully covered offline).
- **Login E2E matrix (php -S + scratch config, 4/4):** dummy seed
  (`any` / `12341234` / `dummy`) → `role: dummy`; real account →
  `role: user`; wrong password 401; forced localhost → `uid: LOCALHOST,
  role: dummy`. JWT carries the `role` claim; client decodes it in
  `jwtVerify` and exposes `UserStore.getRole()` (dummy vs real users
  distinguishable end-to-end; the old `mkPwd.php` default hash pattern is
  superseded by real `password_hash` seeds).
- **There is no user registration** (owner question after phase 05): login
  and sign-up are the same `corsProxyLogin.php` call; accounts exist only as
  `users.csv` rows. What was tested: the full seeding path (users.csv parse,
  bcrypt verify, role claim, 401 path, forced-localhost dummy). What local
  verification does NOT cover (no php-curl on this machine, documented for
  the deployment step): a logged-in token consuming `corsProxyExec2.php`
  end-to-end through the real HTTP layer, plus the live curl matrix —
  recorded in `docs/realtime-source.md` with the no-registration,
  4-hour-revocation-window and pinned-iss/aud caveats.
- **No sandboxing (owner decision, persisted):** the backend stays stateless
  even with the phase-08 agent — follow-up state travels as a compressed,
  sealed token (riski `request-thread.md` pattern: `seal_state`/`open_state`
  HMAC blobs per session). Lessons carried to 08: the seal secret must be
  deployment config, and open failures must surface (riski saw silent thread
  flattening when the secret defaulted).
- **Load strategy + bridge:** `DcNode.fetchFile` = direct → proxy (token) →
  manual bridge (always, now also when logged in), `URLOADPREFIX` payload
  `{id, url}`; downloads tagged `datencafe-<nodeId>-<name>` via
  `src/services/dataBridge.ts` (unit-tested); `WorkFlow.handleDataUpload`
  routes tagged uploads back to the node automatically, unmatched names are
  rejected/reportable, ctx-target uploads unchanged for input nodes.
- **RealTime:** endpoint configurable (default demo host), id-based configure
  (3-option old designs keep loading), restored designs never auto-connect
  (initFlow guard), stop/teardown reused by node removal — unit-tested via
  a FakeSocket + smoke ("restored realtime node does not connect", ws
  events: 0).
- **Headless smoke:** two-phase driver — graphs (36 assertions: gestures,
  edge-drop scoping, export round-trip) and io (25 assertions: bridge upload
  auto-routing, sibling render, unmatched-robustness, realtime restore,
  export with 4 nodes / no edges). All green; `docs/↔` on the fork.
- **Verification status:** typecheck 0 errors, vitest 98/98 (13 files, incl.
  dataBridge, loadStrategy, realtimeRestore suites); web bundle regenerated
  (WorkFlow chunk 1,461.4 kB / 397.7 kB gzip — unchanged within noise; zip
  16.64 MB — see bundle-composition note above for the PDF content story).
- **Deployment checklist for the owner** (real host): cp
  config.php.example → config.php with real paths + NEW jti secret, seed
  users.csv (incl. the demo dummy row with role `dummy`), keys outside the
  web root, then run the live curl matrix incl. HTTPS/redirect cases; the
  proxy refuses to serve until config.php exists by design.
- **User login through the proxy has to be tested later (owner decision,
  2026-12-11):** `php-curl` is now installed on this machine, so the full
  live matrix IS runnable — POST login over HTTP, then a `Authorization:
  Bearer` call against `corsProxyExec2.php` (allow-list + private-range
  refusals through the real HTTP layer, redirect attempt) and the dummy
  vs real user role path end-to-end. Deferred to a later session; the
  offline guard matrix (21/21) and the login matrix (4/4) stand as the
  current coverage.

## Phase 06 hand-over → split-06-ml-lab (drafted, deferred)

`split-06-ml-lab` was drafted (`proposal.md` + umbrella `ml-lab` spec delta;
valid) and is **paused by owner decision until the demo set is fixed** — the
owner will investigate which in-browser training examples fit the lab;
candidate reference: **Karpathy's convnetjs CIFAR-10 demo** (per-layer live
training visualisation == the step-wise/timed requirement). Key pre-dug
facts for the apply session (proposal has the full gap list):
- tfjs survives ONLY in SketchPop/CamPop (canvas→tensor→canvas detours +
  `tf.data.webcam`) and inside the vendored dfConverters build (tfjs as
  dependency!) → slim dfConverters 0.3.0 first.
- Sketch/webcam are unreachable as source nodes: `implemented: false`,
  no sketch node class (factory throws → newNode catch wipes the flow!),
  both popovers are standalone split-01 toolbar harnesses with no
  provider/`UPD-<id>` wiring.
- `InfoPage.vue` tf import is dead commented scratch.
- Bundle cleanup context: 9.7 MB PDF + 10.7 MB img/stories dominate; tfjs
  removal + html2canvas (unused dep) are the code-side wins for phase 06.

## Web-bundle composition (why 16 MB stands after cytoscape/tfjs work)

Owner question after phase 04: the zip barely moved. Measured 2026-12-11
(`datencafe-web-dist.zip` 16.64 MB / unpacked 22.86 MB / 1001 files):

- **~9.7 MB is one PDF**: `public/assets/openData/zeppUni-public.pdf`
  (German slides, linked only from the info markdown
  `src/assets/open/{de,en}.md`). It is already-compressed content — the zip
  cannot deflate it further. **Cleanup candidate (owner hosting decision):**
  move it off the bundle (standalone host or a server-optional path) and
  keep the markdown link — saves ~40% of the whole zip.
- **~6.6 MB `public/img/`** (2.3 MB widget thumbs + tutorial screenshots)
  **+ 4.1 MB `assets/stories/`** (playground JSONs/PDFs/PNGs) — content,
  lossy-compression polish for a later pass.
- Actual JS ≈ 2.7 MB total: WorkFlow 1.46 MB (+ WorkPage 544 kB, index
  712 kB) — includes **@tensorflow/tfjs until phase 06** removes it with the
  ML-lab swap.
- **`html2canvas` is an unused dependency** (imported in WorkFlow.vue, zero
  call sites since split-04's per-chart PNG path) — fold its removal into
  phase 06's dependency cleanup with tfjs.

## Layout improvements for a later phase (owner-requested list)

Not started in split-03; collected from owner verification of the ECharts UI:

- **Node icon resolution still poor in the graph canvas (verified after
  phase 04):** thumbs are 288×288 PNGs but the canvas draws them into
  ~22 CSS px inside 30px nodes (0.75 factor) — perceptibly blurry versus the
  cytoscape background-image rendering, and print/PDF export does not fully
  recover it either. The DPR-aware backing store (0.2.1) helps but the small
  node footprint is the limiting factor. Owner decision moved to a later
  polish pass: candidates are larger node sizes (40–48px), a higher
  icon-to-node ratio, multi-step downscale smoothing in dataPipes, or a
  dedicated crisp icon set for the canvas. Cytoscape is not coming back.

- ~~Chart pane horizontal scrollbar~~ — DONE in split-03 follow-ups: chart
  panes size to the display container (100%, border-box, overflow-x hidden).
- **Chart background light green**: `.dfchart`/`.dfmap` still use hardcoded
  `#cfc` (and `.dftable` `#ccf`) in DanfoPlot.vue — move to `--dc-*` tokens
  (e.g. `--dc-bg-alt`/`--dc-surface`) so tiles follow the theme.
- Same guard applies to future map panes: keep `.dfmap` in sync with the
  token pass.

## Companion-library consumption recipe reminder

Companion branches carry the phase work (dfLib/dfConverters on
`split-02-data-engine`); whenever they change: `npm run build && npm pack` →
drop the tarball into `datencafe/vendor/`, bump the pin (recipe in
`docs/phase-01-notes.md` above), commit the new tarball.

## Process recommendations

- Keep `npm run typecheck` (vue-tsc strict, zero errors) and `npm test` green
  per task; CI (`.github/workflows/ci.yml`) enforces both.
- When a task's implementation reveals a plan gap (like the xlsxReader pull-in
  done in phase 01), add a task group instead of absorbing the work silently.
- README of `datencafe` documents the current dev/test/build/mobile workflow;
  keep it current per phase.

## Phase 05 hand-over → next session (split-07-design-exchange)

split-05 (`split-05-dataset-io-and-proxy`, 15/15 tasks) is **code-complete on
the fork** (`~/repos/datencafe`, branch `split-01-shell-and-mobile`, commits
`b335f6d…4a1a6dd`, nothing pushed) and archived with main specs at
`openspec/specs/{data-engine, node-graph-editor, visualization, dataset-io}`.
Archived so far: 02, 03, 04, 05. Active: `split-07-design-exchange`
(proposal + spec delta, valid), `split-06-ml-lab` (drafted, FROZEN — see
below), `split-01-shell-and-mobile` (15/16, only task 3.3 device check left).
The planning repo (`~/projects/datencafe-upgrade`) holds all phase/02–07
changes uncommitted — owner decides when to commit there.

### What phase 05 delivered (context for 07/08)
- Proxy: `config.php.example` template + git-ignored `config.php`
  (fail-safe 500 until present); SSRF guard module `public/php/proxyGuard.php`
  (verdict-returning, allow-list + unconditional private-range refusal,
  curl pinned: no redirects, http/https, timeouts, sys_get_temp_dir);
  legacy `corsProxyExec.php` deleted; key tools moved to `tools/` (stdout
  only); absolute paths gone from every served file.
- User tiers: JWT `role` claim (`user`/`dummy`; forced localhost = dummy);
  optional 3rd `users.csv` column; `UserStore.getRole()`;
  `tools/proxyGuardTest.php` = 21/21 offline guard matrix; local login
  E2E matrix 4/4 (dummy seed `any`/`12341234`/`dummy`, real account, 401,
  forced localhost).
- Load strategy: `DcNode.fetchFile` = direct → proxy(token) → manual bridge
  (always); `URLOADPREFIX` payload `{id, url}`; node-tagged bridge
  `datencafe-<nodeId>-<name>` (`src/services/dataBridge.ts`, unit-tested);
  upload auto-routing in `WorkFlow.handleDataUpload`; unmatched → alert.
- RealTime: configurable `endpoint` (default demo host), id-based configure
  (old 3-option designs keep loading), **no auto-connect on import**;
  teardown verified by unit + smoke.
- Client: `DEVPROXY` const (GlobalDefs) replaces all inline
  `localhost:9000` literals.
- **No sandboxing (owner decision, persisted):** stateless backend even with
  the agent (phase 08), follow-up state travels as a compressed sealed
  token — riski `request-thread.md` pattern (`seal_state`/`open_state`,
  secret from deployment config, open failures must surface, never silently
  restart a thread). `docs/realtime-source.md` documents deployment, roles,
  bridge and realtime; `docs/design-json.md` does NOT exist yet (phase 07
  deliverable).

### Deferred test (owner decision): proxy login via php-curl
`php-curl` is now installed on this machine. Still to run later:
1. `config.php` with real/scratch values + keys (`tools/mkKey.php` →
   stdout → outside web root), users.csv incl. the dummy row.
2. `php -S` harness note: php -S **changes cwd to the docroot** — the
   forced-localhost branch reads `./private.pem` relative to docroot; the
   real CSV path was tested by connecting via the public-IP/Host trick.
   Port 9000 on this machine is system php-fpm — use another port.
3. Live matrix: POST login → Bearer call on `corsProxyExec2.php`
   (allow-listed public host OK; `127.0.0.1`/`10.x`/`192.168.x`/DNS-localhost
   refused; redirect attempt blocked; dummy-vs-real role path).

### Split-06 (ml-lab): drafted and FROZEN
Owner investigates which in-browser training examples the lab should use
before design/tasks/apply resume. Reference: Karpathy convnetjs CIFAR-10
demo. Pre-dug facts (proposal has the full list): tfjs survives only in
SketchPop/CamPop + the vendored dfConverters build (tf dependency → slim
0.3.0 first); sketch/webcam are unreachable as source nodes (implemented
flags, no sketch class — factory throw would clearFlow!, placeholder WebCam,
popovers unwired to providers); InfoPage tf import is dead commented code;
bundle wins besides tfjs: html2canvas is an unused dep; 9.7 MB PDF dominates
the web zip (owner hosting decision pending).

### Next session: refine + apply split-07-design-exchange
- `openspec instructions design --change split-07-design-exchange` →
  design.md, then tasks (config rules: record migration order + removed
  deps; tasks name repo/paths). Then apply.
- Design decisions owed: **version break policy** (`0.7` immutable string →
  `0.8` with one-shot migration vs tolerated optional fields) and the
  **phase-04 inherited question: compat shim vs strict break** of the
  cytoscape-flavoured `flow` shape (phase 04 shipped the shim in
  `src/services/pipelineGraph.ts`; its pure round-trip tests are the
  migration testbed).
- Gaps to design for: document-order import vs dependency-ordered init
  (join/rename/group need upstream schemas; restoreCurrents is viz-node
  only), thin import validation (field presence only), no actionблe
  per-section errors, `Version` equality check without migration path.
- Impacted code: `pipelineGraph.ts` (shim → serialisation module),
  `WorkFlow.vue` (`initFlow`/`generateFlowUrl`), `GlobalDefs.ts` (`Version`),
  `DcNode.ts` (restoreCurrents generalisation + deferred config), plus docs
  (`docs/design-json.md`).

### Verification recipe (keep for every phase)
- `npm run typecheck` (vue-tsc strict, zero errors) + `npm test` (vitest,
  currently 98/98 in 13 files) per task; CI gates both.
- Headless smoke: chromium + raw WebSocket CDP driver — the phase 04/05
  driver lives at `/tmp/opencode/drive.mjs` with fixtures
  `design-smoke.json` (graphs) / `design-io.json` (io) — SCRATCH, may be
  gone; re-piece from the notes (lessons: inject designs as in-page `File`
  via `DataTransfer`; headless Chromium locale = German (ctx buttons
  "Einstellen/Verbinden/Löschen"); JS dialogs block evaluate — handle
  `Page.javascriptDialogOpening`; the transformed wrapper's rect already
  contains pan/zoom — never subtract translate again; synthetic Firefox
  pointer events all report pointerId 0).
- Two-phase smoke convention (graphs 36 / io 25 assertions) is a good
  pattern for phases that touch both canvas and IO.
- Data-side stores: dflib data stays in `providers` (PubStore wire format =
  rows array) — the design JSON `data` IS that array; empty-object corruption
  taught in phase 05 (`{}` instead of `[]` breaks PubStore).
