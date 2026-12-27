# Tasks: structured-only-search

## 1. One-time migration

- [x] 1.1 `tools/pgGeoTypesMigration.php`: basedir/config resolution +
      `--dry` default-off follow-the-pgMimetypesFromUrl CLI contract;
      stamps `wfs` (service-only WFS urls) / `geojson` (ArcGIS
      FeatureServer/MapServer N/query) ONLY on empty or non-loadable
      mimetypes; per-kind report; idempotent (php -l + dry run counts)
- [x] 1.2 Deployment run: dry first, then the real run against the
      deployment DB via `--basedir-txt ./php/basedir.txt` — record the
      per-kind counts (verified: session evidence + rerun-zero check)

## 2. Crawler inference

- [x] 2.1 `tools/pgCorpusLib.php`: urlDeclaredMime/normalizeRow applies
      the two geo patterns before the generic fallback (verified:
      php locator test or pinned unit via a small harness — no DB)
- [x] 2.2 Crawl dry-run sanity: `--portal ka-tp --dry-run --limit 5`
      maps the AGS/wfs urls with the new kinds without errors
      (verified: session output)

## 3. Shared vocabulary + server filter

- [x] 3.1 sharedConstants.json: `dataset.structuredSearchKinds`
      ("csv,json,geojson,xlsx,shapezip,wfs") -> `npm run constants:gen`
      (verified: TS + PHP emitted, dist synced)
- [x] 3.2 agentSearch.php: hard WHERE on the kinds + wfs/ArcGIS url
      markers, applied to the rerank query AND facet counts (verified:
      curl matrix — pdf-only queries never surface; the wfs/geojson
      rows appear; authorized rows unchanged within the filter)
- [x] 3.3 searchFilters.ts: STRUCTURED_FORMATS extends with `wfs`;
      agentTools loaderClassFor maps the stored `wfs` mimetype ->
      `loadwfs` (verified: unit pins)

## 4. Client simplification (chip removal)

- [x] 4.1 agentTools.ts: the post-search mimetype narrowing + the
      `structuredDropped`/`structuredEcho` path removed; the search
      payload no longer carries any structured flag (verified: unit pins
      — the echo paths gone, searches pass rows through)
- [x] 4.2 searchFilters.ts: `structured` field + `setStructured` +
      active() entry removed; AgentPane.vue chip + hint computeds
      removed; locale keys `searchFilters.structured*` removed (en/de)
      (verified: vitest searchFilter/agentTools pins updated; pane render
      test — structured chip absent)
- [x] 4.3 Genesis scope behavior unchanged (tables pass; the chip's
      noEffect styling gone) (verified: scope chips render test)

## 5. Docs + gates

- [x] 5.1 Docs: README search paragraph (structured-only), docs/agent-
      assistant.md chip description, agent-tools search entry (verified:
      crosscheck — no chip toggling claims left)
- [x] 5.2 Gates: php -l on touched php, vue-tsc clean, vitest green
      (verified: outputs)
- [x] 5.3 Live verification: anonymous search curl (structured-only
      results end-to-end), pane render smoke without the chip
      (verified: session evidence)

## Workflow follow-up

- Owner review of artifacts before apply.
- Deploy: php (agentSearch.php + pgCorpusLib.php) + frontend rebuild
  travel together; the migration runs once on the deployment BEFORE the
  newphp lands (order irrelevant — the filter is forward-only).
