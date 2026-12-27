# Design: structured-only-search

## Context

The mimetype backfill (`pgMimetypesFromUrl`, todo-31 round) mapped
URL-file extensions; WFS capability/service urls and ArcGIS REST query
endpoints carry no file extension, so they stayed empty/unloadable in
the index. The structured narrowing lives client-side, gated by an
agent-pane chip that defaults OFF. Decision set from the owner Q&A:
geo kind stamps (one-time migration + crawl-time), search restricted to
the structured vocabulary, txt excluded from search (LoadText keeps
working manually), the structured chip removed everywhere.

## Goals / Non-Goals

- Goals: the search never surfaces unloadable files; corpus rows for
  WFS/ArcGIS endpoints become loadable + searchable; one toggle fewer.
- Non-Goals: geopackage parsing, removing LoadText, re-crawling, any
  facet UI extension beyond the chip removal.

## Decisions

1. **Migration tool (`tools/pgGeoTypesMigration.php`)** — pgMimetypes -
   FromUrl skeleton (PDO + basedir resolution + `--dry`): UPDATE rows
   with `mimetype IS NULL OR mimetype = '' OR mimetype IN ('html',
   'pdf', ...)` — no: non-loadable NON-empty kinds are left as-is
   EXCEPT the two geo patterns (explicit: service-wfs → wfs overrides
   only empty/'html'/mixed junk; ArcGIS query → geojson). Rewritten
   GetFeature links via the geofix keep their geojson stamp untouched
   (`typeNames`/`outputFormat` in the url = NOT service-only).
   Per-kind counts reported; rerun = no-op (idempotence scenario).
2. **Server-side hard filter (`agentSearch.php`)** — the hybrid query
   gains a hard WHERE per the shared kind list:
   `lower(coalesce(mimetype,''))` matches one of the kinds (tolerant
   substring match mirrors the client `isStructuredMime` semantics) OR
   `url ILIKE '%service=wfs%'` OR `url ~* '/(featureserver|mapserver)/
   [0-9]+/query'`. The kinds list ships as ONE shared constant
   (`dataset.structuredSearchKinds = "csv,json,geojson,xlsx,shapezip,wfs"`
   in sharedConstants.json -> TS + PHP; the PHP side expands it into
   the SQL ANY match). Facet counts run on the same filtered set (facet
   metadata stays consistent with the answer).
3. **Constant evolution** — `STRUCTURED_FORMATS` (searchFilters.ts)
   extends with `wfs` (mimetype `wfs` now maps to LoadWfs in
   `loaderClassFor`; `service=wfs` URL detection stays for raw urls).
   The structured chip's "wfs joins later" scenario (dataset-search)
   is realized.
4. **Client simplification** — `agentTools` drops the
   post-row-filter (`raw.filter(isStructuredMime)`) + the
   `structuredDropped`/`structuredEcho` path; `searchFilters` loses the
   `structured` field + `setStructured` + the inject merge (the search
   payload never carries a structured flag); AgentPane drops the chip
   + the structured hint computeds; locale keys
   `searchFilters.structured*` removed from en/de.
5. **Crawler inference (`pgCorpusLib.php`)** — `urlDeclaredMime()` (or
   the normalizeRow fallback chain) gains the two geo patterns BEFORE
   the generic extension fallback: service-wfs (no typeNames/
   outputFormat) → `wfs`; ArcGIS `/(FeatureServer|MapServer)/N/query`
   → `geojson`. The geofix probe flow (ka-tp) keeps rewriting csv-
   declared WFS exports to their json variants with `geojson` — no
   double handling.
6. **txt exclusion** — by the shared kind list (no txt), LoadText
   unreadable rows leave search results; nothing else changes for the
   LoadText node (manual url/upload ingest unchanged).

## Risks / Trade-offs

- [Migration overwrites 'html' stamps that some consumer depended on]
  → the corpus mimetype is a search/classification field (the loadable
  url stays in the row); overwritten kinds remain on rows whose urls
  are genuinely geo endpoints — verified in the pre-run report.
- [Server filter hides legacy rows a user might hack-load manually]
  → deliberate owner decision ("we don't want to surface any file we
  cannot process"); the picker/search never lied about loadability.
- [WAF-blocked WFS urls stamped `wfs` but unreachable] → the loader
  answers its honest failure path; search visibility is not a
  reachability guarantee.

## Migration Plan

1. Commit the migration tool + run `--dry` against the deployment DB
   (per-kind counts), then the real run (evidence in the session notes).
2. Backend filter + client simplification + chip removal ride the next
   frontend/PHP deploy (no config change; the kind constant is
   compile-time).
3. Rollback = previous PHP/frontend bundle (the migration's mimetype
   stamps stay — they are correct data, and the old bundle's client
   narrowing accepts them).

## Open Questions

None — owner decisions recorded (txt excluded; geo stamps; chip removed).
