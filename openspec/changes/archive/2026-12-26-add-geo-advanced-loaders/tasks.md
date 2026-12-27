# Tasks: add-geo-advanced-loaders

## 1. In-house shapefile reader

- [x] 1.1 `src/services/shapefile.ts`: zip extraction (jszip), .shx/.shp
      binary geometry reader (point/polyline/polygon, Z/M tolerated),
      .dbf attribute reader (dBASE III/V field descriptors), .prj passthrough
      — verified: vitest unit tests over a synthesized point archive and a
      polygon archive (geometry kinds, attribute join, prj crs)
- [x] 1.2 Honest failure contract: missing .shp/.shx member or unknown
      shape code -> explicit error result naming the member/code (no
      partial publish) — verified: vitest pins
- [x] 1.3 Real-corpus regression: one shapezip url from the indexed ka-tp
      corpus loads through the reader (fetch in a live smoke, feature
      count > 0) — verified: smoke log in session notes

## 2. WFS client

- [x] 2.1 `src/services/wfs.ts`: GetCapabilities (version-tolerant
      2.0.0 -> 1.1.0 -> 1.0.0 retries), FeatureTypeList parse (name +
      title), GetFeature `outputFormat=json` with the feature cap —
      verified: vitest mocks (XML fixtures for 2.0.0 + 1.1.0,
      GetFeature FeatureCollection mapping, failure -> explicit error)
- [x] 2.2 Cross-origin chain: capability/feature fetches ride the
      TestFetch json path with proxy fallback (verified: mock ordering —
      direct miss then proxy hit)

## 3. Advanced nodes

- [x] 3.1 `LoadShapeZip.ts` + `LoadWfs.ts` classes: url/upload configure,
      publish-on-configure, featureset port contract identical to LoadGeo
      (validation delegated), captured warnings on failures
      (verified: vitest class tests mirroring loadGeo refusal pins)
- [x] 3.2 Node registry: nodeTypes.json entries (expert flag, icon
      asset, function/info catalog texts en/de within the 600/300
      digest bounds), factory cases, port map rows, tile assets
      (verified: nodeTypes floor/registry tests + catalog digest bounds)
- [x] 3.3 Popover config: url option (both), upload for LoadShapeZip,
      layer select fed by capabilities for LoadWfs (re-selection
      re-fetches) (verified: CDP popover smoke — layer list renders,
      selection fetches)

## 4. Structured vocabulary + picker wiring

- [x] 4.1 `STRUCTURED_FORMATS` + `shapezip` (searchFilters.ts) — the
      structured chip, DB narrowing and the shared constant test pins
      updated (verified: vitest searchFilter/scope pins)
- [x] 4.2 Picker mapping: `loaderClassFor` shape(zip) -> `loadshapezip`;
      url `service=wfs` -> `loadwfs` (ahead of the mimetype match) —
      verified: unit pins + one search-ui smoke row check
- [x] 4.3 Standalone search structured-only: grouping keeps packages with
      at least one loadable resource (structured constant incl. shapezip,
      plus `service=wfs` urls); structureless-only packages dropped —
      verified: vitest grouping pins (pdf/aspx-only packages vanish,
      wfs/shapezip packages stay)

## 5. Gates + docs

- [x] 5.1 Constants codegen pass (feature caps, WFS timeouts) + dist sync
      (verified: `npm run constants:gen` rerun diff empty)
- [x] 5.2 Docs sync: README data-engine section (advanced geo loaders),
      docs/agent-tools.md catalog note, spec `geo-nodes` delta side
      (verified: docs crosscheck — no stale "geojson only" claims)
- [x] 5.3 Full gates: vue-tsc clean, vitest green, npm audit 0 (no new
      deps) (verified: command outputs)
- [x] 5.4 Live smoke: both nodes load REAL corpus sources (shapezip url
      -> featureset, WFS layer -> featureset) — verified: CDP smoke +
      screenshot, evidence in session log

## Workflow follow-up

- Owner review of artifacts before apply.
- Archive ORDER matters: `decouple-agent-and-search` must archive FIRST
  (creates the standalone-search main spec); this change's
  standalone-search delta (structured-only results) merges onto it.
- Deploy = frontend rebuild only (no php changes).
