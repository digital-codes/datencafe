# Design — add-govdata-remote-search

## How GovData is searched (verified API digest)

Endpoint (`ckan.govdata.de`, CKAN Action API, CORS `*`):

```
GET /api/3/action/package_search?q=<query>&fq=<filter>&rows=25&start=0
     &sort=<relevance|metadata_created desc|metadata_modified desc>
     &facet.field=["res_format","groups","organization"] (URL-encoded)
     &facet.limit=10&facet.mincount=1
GET /api/3/action/package_show?id=<dataset uuid or name>
```

- Facet VALUE FORMS (this trips naive clients): `res_format` values are EU
  authority **URIs**; the UI sends labels (CSV/GEOJSON/JSON/XML/HTML/…) and
  maps to URIs before building `fq`. `groups` are slugs (tran, econ, soci,
  gove, educ …). `organization` are slugs (open-nrw, open-data-bayern,
  mcloud, destatis …). Human titles for both come back in `search_facets`
  (each facet item: label + count).
- Pagination: CKAN `start`/`rows`; keep requests ≤ 25 rows (DoS-courtesy +
  existing clamp). Hit count: result.count (175,600 for the empty query).
- Result mapping: prefer resource.download_url, then access_url; format
  label from resource.format; DCAT-AP.de extras (publisher_name, spatial,
  theme, frequency) stay available via package_show for the detail path
  (already used by the existing update-check flow via dataset_id).

## Implementation shape (client-only)

- `src/assets/datasets.template.json`: govdata `api` becomes the absolute
  URL `https://ckan.govdata.de/api/3/action`. The parser in
  `ckanKeywordSearch()` treats `api` starting with `http` as absolute URL
  (verbatim), else joins `${portal.url}${portal.api}` (unchanged path form).
  CRLF warning: the file is CRLF — patch with context, never overwrite.
- `src/services/agentTools.ts` — extend the portal branch of `ckanSearch`:
  - facets/sort/start params flow through `where: "portal"` for govdata
  - facet label↔URI map for res_format as a small const (labels from
    `search_facets` titles at runtime; URIs constructed from the label when
    needed for fq — the verified URI prefix is
    `http://publications.europa.eu/resource/authority/file-type/<label>`)
  - results get `search: "portal-live"` + `total`; the DB branch keeps
    `search: "db"` (exists today)
  - failure paths: fetch timeout (existing bounded fetch helpers) and
    `success:false` → throw with cause; the agent tool already surfaces it
- **No PHP, no DB change.** The live search is read-only remote HTTP with
  browser-fetch (CORS preflight verified: `Access-Control-Allow-Origin: *`).
  If a future deployment needs to relay (proxy policy change), the existing
  `corsProxyExec2.php` pattern is the fallback — not part of this change.
- **UI**: the search scope selector (agent search chips / portal selection
  in AgentPane.vue) gains the explicit live-govdata scope; chips for the
  three facet dimensions render out of the facet response. Locate the exact
  component contract at apply time (`searchFilters.ts` chip store already
  exists and rides along unchanged).
- **Spatial filter math**: geometry bounding box per result from the parsed
  `spatial` GeoJSON (Point → degenerate box; Polygon/MultiPolygon →
  min/max over first-coordinate ring pairs; Feature/FeatureCollection
  dereferenced when the extra wraps them); intersection test is simple
  overlap of the two boxes. No turf dependency needed. A later refinement
  could test point-in-polygon at the client — out of scope here; the box
  approximation over the dataset's own geometry is documented in the
  result (bbox filter ≈ geometry-bbox intersection).

## Verification plan

- Unit (run-pure-jest.sh until jest is repaired): facet label→URI map
  (CSV → the authority URI), api-URL routing (absolute vs path), rows/start
  clamps, result mapping with a recorded fixture (fahrrad package_search
  JSON), failure mapping (HTML error page → explicit error).
- Live smoke (node/curl): govdata live query "fahrrad" with CSV facet →
  count 16; sort newest → first result ≥ later ones; paging start=25
  continues; package_show by returned dataset_id.
- Agent-pane smoke (browser): DB scope unchanged (ka-tp query still
  db-served), live scope returns results with the live marker, no console
  errors; `npx tsc -p tsconfig.json --noEmit` = 0 before commit.
