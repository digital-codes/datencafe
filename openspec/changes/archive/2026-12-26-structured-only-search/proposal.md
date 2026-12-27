# Proposal: structured-only-search

## Why

The search still surfaces datasets the app cannot process (pdf, html,
empty mimetypes): the femme-type backfill never covered WFS/ArcGIS query
endpoints, and the structured narrowing rides an opt-in chip (off by
default). The owner decision: the app only surfaces files it can load —
search is structured-only everywhere, no toggle, and the corpus gains
the missing geo type stamps (one-time migration + crawl-time).
The search scope keeps only the loader-backed vocabulary (csv, json,
geojson, xlsx, shapezip, wfs); `.txt` rows are explicitly excluded from
search (owner decision — still loadable manually).

## What Changes

- **One-time migration** `tools/pgGeoTypesMigration.php` (pgMimetypes-
  FromUrl pattern): stamps `wfs` on service-only WFS urls / `geojson`
  on ArcGIS FeatureServer/MapServer `N/query` rows (only where the
  stored mimetype is empty or non-loadable), typeahead loop over the
  corpus, deployment-run evidence recorded.
- **Crawl-time typing** (`tools/pgCorpusLib.php urlDeclaredMime/normalizeRow`):
  the same inference for future crawls (service=wfs without a committed
  layer/GetFeature marker → `wfs`; FeatureServer/MapServer `N/query` →
  `geojson`).
- **Structured vocabulary**: `STRUCTURED_FORMATS` / the shared search
  kinds constant extends with `wfs`; the picker mapping accepts the
  stored `wfs` mimetype → `loadwfs`.
- **Hard narrowing (server)**: `agentSearch.php` restricts every DB
  result set to loadable rows (mimetype in the shared kinds OR url
  wfs/ArcGIS markers) — the client-side mimetype narrowing and its
  `structuredDropped` echo in `agentTools.ts` become obsolete (removed).
- **UI: the structured chip is removed** (the agent pane kategorie row
  keeps scope chips + reset; the store's structured field dies; Genesis
  lives on as always-narrowed-agnostic).
- The standalone (toolbar) search keeps its structured-only grouping
  (server filter now redundant, harmless) and gains nothing.

Out of scope: geopackage support, live-live scope fq changes (the govdata
narrowing becomes unconditional with the same kind set), dedupe of the
content, LoadText removal (it loses search visibility only).

## Capabilities

- New Capabilities: none
- Modified Capabilities:
  - `dataset-search` — structured-only searching (chip removed, hard
    server narrowing) + crawler mimetype inference for WFS/ArcGIS.
  - `agent-assistant` — the pane chip row without the structured chip;
    search scope chips contract updated.

## Impact

- `tools/pgGeoTypesMigration.php` (NEW), `tools/pgCorpusLib.php`,
  `public/php/agentSearch.php` (hard filter + shared kind constant),
  `tools/constants/sharedConstants.json` (structuredSearchKinds incl.
  wfs -> `npm run constants:gen`), `src/services/searchFilters.ts`
  (structured field/`setStructured` removed), `src/services/
  agentTools.ts` (chip injection + echo removal; loaderClassFor 'wfs'),
  `src/components/agent/AgentPane.vue` (chip row), locale keys.
- One-time deployment run: `php tools/pgGeoTypesMigration.php
  --basedir-txt ./php/basedir.txt` (dry first), then the row counts in
  the session notes.
- Tests: server filter pins (php curl matrix), mapping/echo-removal
  unit tests, pane render tests updated (structured chip gone).
