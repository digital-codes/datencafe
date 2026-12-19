# Proposal — add-govdata-remote-search

## Why

The workbench's dataset search serves the locally harvested corpus through a
Postgres-backed hybrid search (dataset-search capability, `agentSearch.php`).
That corpus is a fraction of the GovData catalog: the full GovData metadata
catalog holds **175,600 datasets** (verified live 2026-12-20), far beyond what
should be imported into the index — every crawl would pull six-digit row
counts. The user therefore wants an extra search function for GovData that
queries the portal live instead of the database.

The plumbing half-exists and is broken for exactly this portal: the client's
`ckanKeywordSearch()` (src/services/agentTools.ts) already hits
`${portal.url}${portal.api}/package_search` with a rows clamp and result
mapping, and `datasets.template.json` declares a `govdata` portal — but with
`url: https://govdata.de`, `api: /api/3/action`. That host answers 404
(govdata.de is a Liferay front; its CKAN API does not live there). The real
CKAN Action API is:

```
https://ckan.govdata.de/api/3/action/package_search   (verified: success:true)
https://ckan.govdata.de/api/3/action/package_show     (verified)
```

Verified live API properties (2026-12-20):

- `q` free-text (German works: "fahrrad" → 440 hits); catalog `rows=0` → 175,600
- `fq` filter queries (`res_format:CSV` → 16 of 440), facet values are EU
  authority URIs (`http://publications.europa.eu/resource/authority/file-type/CSV`)
- `facet.field=["res_format","groups","organization","tags"]` (URL-encoded JSON
  list) + `facet.limit`/`facet.mincount` → counts + human titles in
  `search_facets` (groups: tran/econ/soci/gove/educ; orgs: open-nrw,
  open-data-bayern, mcloud, …)
- `sort=metadata_created desc|asc, metadata_modified …`, `rows`/`start` paging
- `package_show?id=<uuid>` → DCAT-AP.de record with full resources
  (access_url/download_url/format/issued), extras (publisher_name, spatial,
  theme, frequency)
- **CORS `Access-Control-Allow-Origin: *`** — the API is directly
  browser-callable from the workbench origin

## What Changes

- **Portal routing fix**: `datasets.template.json`'s govdata portal gains
  access to the real API host; `ckanKeywordSearch()` uses it. Backward
  compatible: `api` values stay paths when unset, absolute URL supported for
  govdata.
- **Extra search provider beside the DB search**: the dataset search treats
  govdata-live as a first-class scope (`where: "portal"` now functional for
  govdata). Results carry the existing contract fields (portal, package/id,
  title, notes, license, url from a downloadable resource) plus a live marker
  (`search: "portal-live"`) and the total hit count. No DB writes anywhere —
  purely remote, read-only.
- **GovData facets**: res_format / groups / organization facets requested via
  `facet.field`, mapped to UI-friendly labels (EU authority URI → CSV, GEOJSON,
  …; group slug → Mobility/tr-econ label); facet chips become `fq` filter
  queries on the next round-trip.
- **Sort + pagination**: relevance (default), `metadata_created desc`,
  `metadata_modified desc`; `start` paging in clamped steps.
- **Georeferenced filtering, client-side**: GovData's server-side spatial
  search does not work (verified 2026-12-20: `ext_bbox` is ignored —
  identical counts with Karlsruhe, Baltic or no bbox; no indexed spatial
  field, `extra_spatial:*` → 0). The `spatial` extra on the datasets carries
  GeoJSON (Point/Polygon/MultiPolygon) and appears in package_search results
  for a substantial share of topical hits (verified: 24 of 50 for "fahrrad").
  The live search therefore fetches a bounded page set and filters by
  bounding-box intersection locally, with an honest recall note (filter acts
  within the fetched pages only).
- **Honest failure**: API down/malformed → explicit error state, no silent
  empty result set (matches the DB-search failure doctrine).

## Capabilities

### New Capabilities

- `govdata-live-search`: the read-only live search over GovData's CKAN
  Action API — endpoint routing, query/facet/sort/paging surface, result
  contract, failure behaviour. (Hosted in the dataset-search spec, deltas
  below.)

### Modified Capabilities

- `dataset-search`: requirements for the live provider sit beside the existing
  hybrid-DB-search requirements; the "Postgres-only backend" requirement is
  scoped unchanged (still the only semantic DB backend — the live search adds
  no DB path).

## Impact

- `src/assets/datasets.template.json` (govdata `api` absolute URL)
- `src/services/agentTools.ts` (api-URL routing, facets, sort, start, live
  marker, hit-count in the portal path; no change to the DB path)
- Search UI scope entry for "GovData (live)" wherever the search scope selector
  renders (AgentPane chips / search UI component — locate at apply; no new
  workbench node needed)
- `public/php/*`: unchanged — the live search runs client-side (CORS allowed,
  verified); no new PHP route, no DB schema change
- Deployment note: deployments fill the template per host; the absolute-url
  `api` form must survive the deployment's template fill
