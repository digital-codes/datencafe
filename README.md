# Daten.Cafe

**Prototype - Alpha state**

Simple *No-Code*/*Agentic* browser-based data processing and visualisation tool.

Daten.Cafe draws heavily from open-source low/no-code tools, in particular
[KNIME](https://www.knime.com/) and [Orange3](https://orangedatamining.com/).
Most node icons come from Orange3. Daten.Cafe does **not** aim to be a
full-blown data-science platform.

Agentic features require access to a local or remote language model with good
tool-calling and instruction-following behaviour (for example
Qwen/Qwen4-35B-A3B).

The goal of Daten.Cafe is to offer an intuitive way to learn core data
literacy skills: understanding data, transforming data, and visualising
results.

Prototype: [Daten.Cafe](https://daten.cafe)  
Background story: [Medium](https://medium.com/@digital_codes/daten-cafe-no-code-for-data-literacy-c08201b7f181)

The instructions page covers stories, tutorial, workspace and account topics
to get started quickly. Node actions are opened with a **long click**.
Daten.Cafe also works on mobile devices (switch between flow and chart with the
yellow toggle button).

Visit the prototype for details on the current implementation status.

## License

Distributed under the **Permissive Software License with AI Notice (PSL-1.3)** — see [LICENSE](LICENSE); the same license as the [riski](https://github.com/digital-codes/riski) project. Copyright (c) 2026 Andreas Kugel, to the extent copyright exists.


## Framework and Libraries

Framework is [Vue](https://vuejs.org/) version 3 built with [Vite](https://vite.dev/), UI kit is [Vuestic UI](https://ui.vuestic.dev/). The former Ionic 6 shell was replaced in the modernization phase 01 (Vite toolchain, Vuestic layout/theme, vue-router, vitest). Documents (text content) are in German, code and specs in English.

The data engine runs on the in-house [dfLib](https://github.com/digital-codes/dflib) DataFrame (npm-installed from their GitHub repositories since the phase-08 round; danfojs and TensorFlow.js are gone from the pipeline - tfjs survives only behind the dfConverters conversion boundary until the ML lab phase).

Flow editor is the in-house [dataPipes](https://github.com/digital-codes/dataPipes) canvas library (npm-installed from its GitHub repository, dependency-free), wrapped in `src/components/PipelineCanvas.vue` with the design-JSON flow compat shim in `src/services/pipelineGraph.ts` (modernization phase 04; cytoscape + cytoscape-edgehandles are fully removed). Nodes are drawn with type-specific shapes/colours and widget thumbnails, edges are created by long-press → "Verbinden" → drag to the target node (multi-port targets get a port-choice widget that survives the drop tap and closes only on a port pick or its Cancel action), input ports keep single-occupancy, and the whole graph serialises deterministically for the design JSON. Pipelines are tracked as directed acyclic graphs: a validity tracker (`src/services/pipelineDag.ts`) derives per-node states (computing / valid / stale / needs-config), driving the transient star on computed nodes, dotted edges while a feed carries no valid data, loop-refusal on connect and acyclicity validation on design import (dataPipes >= 0.2.2 per-edge line styling) — details in docs/pipeline-dag.md. Parallel edges between the same node pair (one source wired to two input ports of one destination) fan out automatically as separated curves, so each wire, label and arrow stays visible and selectable (dataPipes >= 0.3.0). The canvas owns its own gesture layer on touch devices (`touch-action: none` on the canvas host — node drags, background pan and pinch zoom are never taken over by page scrolling; dataPipes >= 0.3.0), and the node picker shows short class names at every viewport width. Derived columns are pandas-style: the "Spalten ableiten" node (dfmath, expert mode) offers three guided operation lines — a primary column with an optional second column (two-column operator result in a new, prefilled-name column), a scalar line, and a conversion line (parse strings to numbers, to-string, numeric shaping round/floor/ceil — results in their own columns, sources pass through unmodified); lines 2/3 park via the empty primary choice, and the config popover keeps a top Close control reachable on tall content — while the AddCols merge node deliberately sticks to column merging (Ignore / Only-A / Only-B / Append, no arithmetic). The canvas follows the app theme: `src/services/flowTheme.ts` writes label/edge/selection colours onto the dataPipes instance behind a shape guard, and the pane background is a themed CSS override (dataPipes repaints its wrapper inline on every render); PNG/PDF/screenshot exports always render in the light palette.

Visualizations run on [Apache ECharts](https://echarts.apache.org/en/index.html) (canvas renderer, modular `echarts/core` imports) behind the shared adapter `src/services/echarts.ts` — chart tiles are declarative configs (`src/assets/charts/*.json`) with i18n label keys and light/dark theme presets following the `--dc-*` theme tokens (modernization phase 03; Plotly/danfojs plotting was removed). Data table views are plain HTML.

Maps render with [Leaflet](https://leafletjs.com/): raster tile sources are configured in `src/services/mapTiles.ts` (public OSM/BKG templates or the same-origin tile proxy when logged in), GeoJSON overlays drawn client-side, map image export composites tiles + overlay in the browser (modernization phase 03). Two advanced geo loaders round out the source family (expert mode, `add-geo-advanced-loaders`): `loadshapezip` reads zipped ESRI shapefile archives (.zip with .shp/.shx/.dbf, in-house binary readers — point/line/polygon kinds, attributes joined from the .dbf, .prj CRS passthrough) and `loadwfs` reads WFS services (version-tolerant GetCapabilities, layer select from FeatureTypeList, bounded GetFeature with the ADVERTISED json output format) — both publish FeatureCollections on the same featureset port as `loadgeo`; the structured search vocabulary carries `shapezip` (`add-geo-advanced-loaders`, so the standalone search offers those datasets and the picker types them into the loaders; WFS service urls type to `loadwfs`), and the `geoappend` processor stacks two FeatureCollections into one (the addrows-analog for the geo path — two WFS layers or city extracts render together on one pointmap; `add-geo-append-node`).

Orange3 [widget symbols](https://orangedatamining.com/widget-catalog/) are used when possible.

**XLSX**

Excel files are opened by the in-house [xlsxReader](https://github.com/digital-codes/xlsxReader) library (JSZip + browser XML only). The SheetJS `xlsx` package is fully removed from the app and its dependency tree.


### Data Processing 

#### Node Types

To date (April 2023, tag 0.3x), the following elements are considered to be implmented. Only a (small but usefull) subset is available yet.

  * Data Access
    * Load from Server
    * Load local
    * Start download via link (cord workaround) 
    * Save local

  * Text Pipeline (0.8)
    * Load text file (URL or `.txt` upload) — one `line` column, one row per
      non-empty line; empty/whitespace-only lines are dropped; decoding is
      umlaut-safe: UTF-8 first, windows-1252/latin-1 fallback
      (`public/data/sampleText.txt`, `public/data/sampleText-1252.txt`)
    * Bag of words (bag of words) — joins the selected text column into ONE
      corpus, counts case-insensitive umlaut-safe tokens, publishes
      `word` + `count` sorted by count; optional stopword input (port B):
      one stopword per row removes matching tokens
      (`public/data/stopwords_en.txt` / `public/data/stopwords_de.txt` are
      ready-made stopword lists for the input)
    * Word cloud — draws the bag-of-words result on a rectangular pane
      canvas, word size scales with the count, PNG export like other
      display nodes

  * Single Item Operations
    * Statistics (Describe)
    * Select Columns
      * Rename option
    * Filter Rows
      * By Feature(s)
      * By Group
    * Reindex
    * To Timeseries
    * Resample
    * Simple Math Operations
      * Scale
      * Offset
      * Fill-NA (Impute)

  * Dual Item Operations
    * Join on Index
    * Join on Feature
    * Math Operations
      * Add/Sub
      * Multiply
      * Divide (Ratio)
    * Correlation

  * Geo Ops
    * Extract properties from features
    * Create properties from features => color for Chropleth maps

  * Utilities
    * Load flow
    * Save flow
    * Export flow (png, pdf)

  * Visualizations
    * Distribution /Histogramm 
    * Table
    * Line chart
    * Bar chart
    * GeoMap
      * Points
      * Choropleth



#### Edge Types

Probaly only DataFrames and scalars. 

### Viz

Charts render through the in-house ECharts adapter (line/bar/scatter from tile configs, histogram as binned bar series). Per-chart PNG export uses the ECharts canvas (`getDataURL`, pixelRatio 2). Maps run on Leaflet with raster tile configs and in-browser tile+overlay compositing for map export. [Plotly](https://plotly.com/javascript/) is fully removed (modernization phase 03). The word cloud display renders on its own canvas via the vendored wordcloud2.js code (see Credits) and exports through the same canvas.


### Icons

Basics: free [fontawesome](https://fontawesome.com/icons) icon set

Individual SVGs and SVG-SPrites from [here](https://fontawesome.com/download)

If PNG icons needs, convert SVG like so (note: inkscape export is -e ?):

> for i in *.svg; do inkscape -w 256 -h 256 $i -e `basename $i .svg`.png ; done
> for i in *.svg; do inkscape -w 256 -h 256 $i --export-type=png `basename $i .svg`.png ; done

Add border to icons like so

> for i in *.png; do convert \$i -bordercolor transparent -compose over  -border 16 ../icons-bordered/$i; done

Note: remove the slash in front of \$ ...


## Dataset loading, proxy and realtime source

The app loads external datasets in three steps (direct fetch → login+proxy →
manual download/upload bridge with `datencafe-<nodeId>-<name>` naming), keeps
its WebSocket realtime source configurable per node, and runs the same-origin
PHP proxy with a JWT role claim (`user` / `dummy`) plus an SSRF guard.
All file loaders decode text umlaut-safe: bytes are decoded strict-UTF-8
first and fall back to windows-1252, so latin-1 portal CSVs/JSONs carry
correct umlauts in column names and cell values (fixtures
`public/data/sampleLatin1.csv`, `sampleLatin1.json`, `sampleLatin1-geo.json`
mirror the `sampleText-1252.txt` pattern).
Deployment details (basedir + access.ini setup, users.csv roles, key management, allow
list, sandboxing decision) live in [docs/realtime-source.md](docs/realtime-source.md).

## Design documents

The complete design (graph, node configs, store data, story metadata) is
saved to and restored from one JSON file in the **0.8 design document
format** — with schema validation and a one-shot migration for older 0.7
designs. The format, its deterministic ordering rules and the
choice-preservation contract on import are documented in
[docs/design-json.md](docs/design-json.md) (modernization phase 07).

## Agent assistant

A chat assistant in the workbench reads the pipeline, searches open-data
portals (CKAN keyword + hybrid Postgres vector/trigram search with facet
filters and related-dataset modes) and edits
the design through
the app's validated node paths — with plans the learner approves, trace
entries for every call and undoable steps. Clearing or reloading a design
(wastebin tool, JSON import) resets the conversation to a fresh session.
Dataset discovery is also available WITHOUT the assistant: the toolbar
magnifier opens the standalone dataset search (works logged-out — client
component + the same search backend only), lists up to 20 datasets with
portal shortcut, title and description excerpt as a multi-select, and the
checked datasets BECOME the assistant's discovery lock (shown in the pane,
releaseable from either side); a per-dataset resource picker loads checked
resources directly onto the canvas as typed loader nodes
(decouple-agent-and-search).
Search is structured-only: the corpus and live scopes surface only
loader-backed datasets (csv, json, geojson, xlsx, shapezip, wfs — the
server restricts result sets; `pgGeoTypesMigration.php` stamped the geo
kinds on WFS/ArcGIS rows once, the crawler types them at harvest) — no
narrowing toggle exists. The pane keeps one compact chip row: a
kategorie chip per scope (Portal (Datenbank), GovData (live), Genesis). Plan cards are machine-actionable: each step is a validated
write-tool call (addNode/configureNode/connectNode), and the approval
chips — approve, or "try it" to build and review on the canvas — run the
plan deterministically in plain TypeScript (no model turns, no searches
during execution); corrections flow back as chat messages. The
CSV loader carries a label option (constant column with the file-name
stem as value) that makes stacked multi-file frames groupable. Beyond the open-data portals
it searches the official GENESIS-Online database of the Statistische
Bundesamt live (anonymous term search over tables/statistics; a
`get_genesis_data` call fetches one table through a server-gated bridge
into a bounded preview plus a same-origin JSON loader URL that the
standard `loadjson` node ingests — the payload is the destatis `ffcsv`
long format (one row per value, verbatim category labels), with tables
over the ~40,000-value dialog limit fetched as time windows and merged —
no catalog import, registration credentials
stay server-side in the deployment `config.ini`) and the full GovData
catalog live (**GovData (live)** scope, add-govdata-remote-search:
175k+ datasets via the `ckan.govdata.de` CKAN Action API with
facets/sort/paging plus a client-side bbox geofilter over the `spatial`
GeoJSON extra — no catalog import, read-only). Node semantics reach the
assistant through per-node `function` texts in `src/assets/nodes/nodeTypes.json`
— operational descriptions (pandas/SQL/NumPy notation; see
`docs/node-function-review.md` for the expressibility review). Setup (config.ini tiers, index
build, prompts) lives in [docs/agent-assistant.md](docs/agent-assistant.md)
(modernization phase 08); curated procedures/skills (recipes + the roadmap
to real MCP skills) in [docs/agent-skills.md](docs/agent-skills.md).

### Credits & Prior Art

The dataset-search improvement (facet filters, facet counts, related
dataset modes) follows published patterns; concepts only — no code was
copied. Thank you to:

- **[ParadeDB `pg_search`](https://github.com/paradedb/paradedb)**
  (Apache-2.0) — in-Postgres faceting/aggregates shaped the "one system"
  approach of the facet endpoint.
- **[Supabase hybrid search](https://supabase.com/docs/guides/ai)**
  (Apache-2.0) — vector + lexical fusion with one SQL function and filter
  plumbing; the filter-partitioned ANN pool refinement follows their
  documented guidance.
- **[CKAN](https://docs.ckan.org)** (`package_search` facet semantics,
  AGPLv3; concept reference only) — count-under-filters and
  own-dimension-exclusion facet behavior; the related modes generalize
  CKAN's dataset/resource relations.
- **[pgvector](https://github.com/pgvector/pgvector)** (PostgreSQL
  License, Andrew Kane) — HNSW similarity search, `<=>` operators and the
  index-filtering behavior this endpoint leans on.
- **Faceted-navigation UI conventions** — the chip/count idiom common to
  Solr, [Meilisearch](https://www.meilisearch.com) (MIT) and
  [Typesense](https://typesense.org) (GPL-3.0) facet widgets.
- **Reciprocal Rank Fusion** (Cormack et al., SIGIR 2009) — considered
  and rejected for ranking (the weighted vector/trigram blend stays);
  credited as prior art.
- Vendored code credits: `src/vendor/wordcloud2.ts` contains the word cloud
  layout engine, adapted (ES-module wrap only) from
  [timdream/wordcloud2.js](https://github.com/timdream/wordcloud2.js) — ©
  2011–2019 Tim Guan-tin Chien and contributors, MIT license (the original
  license header is kept in the vendored file).




The project is distributed under [PSL-1.3](LICENSE), a permissive
license-with-AI-notice.


## Development


### Get started

 1. Download repo
 2. Install
 > npm i
 3. Run dev server (hot module replacement)
 > npm run dev
 4. Open Browser at http://localhost:5173/ 

### Dependency provenance

The companion libraries (dfLib, dataPipes, dfConverters, xlsxReader) are
npm-installed **from their GitHub repositories** with semver ranges over
pushed version tags (`github:digital-codes/<repo>#semver:~0.x`) — no
`file:` sources, no vendor tarballs; the lockfile pins the resolved
commits. Upgrades = merge the library release, bump the range. Note
npm 12+: git sources need `allow-git=root` (project `.npmrc`) and the
approved `prepare` builds are listed under `allowScripts` in
`package.json` (pinned to the repo commits). dfconverters declares
dflib as a peer dependency (`>=0.2.0`) — satisfied by datencafe's own
pin. Fallback if a tag cannot exist: pin the exact commit sha.
Server-side PHP dependencies are composer-managed: `public/php/vendor`
is never in git or the web bundle — deployments run `composer install`
(against the committed lock) before smoke-testing, and the bundle step
is `npm run bundle` (builds + zips, excluding `dist/php/vendor`).
For update-only deployments that keep the large static files (data,
fonts, img) and `dist/php/vendor` server-side, `npm run build_min`
builds, prunes those from `dist/`, and zips the rest to
`datencafe-web-dist-min.zip` (run `npm run build` again afterwards to
restore the full `dist/` for local preview).

### Named constants (single source per value)

No literal constants in logic code (owner rule, applies in every
language; see the global `named-constants` skill). Cross-language values
(PHP relay + TS client) come from ONE shared source:

    tools/constants/sharedConstants.json   (edit here)
    npm run constants:gen                  (regenerate)

which emits the committed bindings
`src/services/generatedConstants.ts` (client) and
`public/php/generatedConstants.php` (relay/endpoints; `dist/` synced at
build). Never edit the generated files. UI style values (spacing,
control sizes) live as `--dc-*` design tokens in `src/theme/theme.css`
instead — component styles reference them with `var(--dc-...)`; JS
runtime behaviour values (timings, canvas math) stay in the generated
TS module. Regenerate after editing the JSON source; `constants:gen`
runs before the build when either side is out of date.

### Quality gates

- type-check (strict TS over app and tests, including .vue)
 > npm run typecheck
- unit tests (vitest)
 > npm test
- production build to static assets in `dist/`
 > npm run build

`tsconfig.base.json` holds the shared strict TypeScript base; companion
libraries (dfLib, dfConverters, xlsxReader, dataPipes) extend it.

### Mobile / PWA (installable web app)

- the native Capacitor targets (Android/iOS) were dropped on 2026-12-13 —
  the runtime never imported any `@capacitor/*` package; the mobile path is
  now the same web build served as an installable PWA
- the production build ships the PWA pieces (manifest, offline-shell service
  worker, icons); install by opening the deployed site in a mobile browser
  and using "Add to home screen"
- the service worker is versioned (`datencafe-shell-v2` in `public/sw.js`;
  current: v2 adds the title-bar logo to the offline precache — 2026-12-18);
  bump the name when shipping a new shell generation


