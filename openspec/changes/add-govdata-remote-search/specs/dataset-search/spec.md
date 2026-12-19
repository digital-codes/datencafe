# Spec Delta — dataset-search (govdata-live-search)

## ADDED Requirements

### Requirement: GovData portal routed to its CKAN Action API

The govdata portal entry SHALL resolve its search requests against
`https://ckan.govdata.de/api/3/action` (the CKAN Action API), not
`https://govdata.de`. Portal configuration SHALL support an `api` value that
is an absolute URL (used verbatim) as well as the existing path form
(appended to `url`). Portals without an absolute URL keep today's behaviour.

#### Scenario: govdata search reaches the API

- **WHEN** a live search runs with the govdata portal scope
- **THEN** the request goes to `https://ckan.govdata.de/api/3/action/package_search`
- **AND** a successful response is not a 404 HTML page

#### Scenario: Other portals unchanged

- **WHEN** a live search runs with the ka-tp portal
- **THEN** it still queries `https://transparenz.karlsruhe.de/api/3/action/package_search`

### Requirement: Live search surface (query, facets, sort, paging)

The live govdata search SHALL support: free-text `q`; facet filters over
`res_format` (format label → EU authority URI mapping), `groups` (group
slugs) and `organization`; sort by relevance (default), `metadata_created
desc` and `metadata_modified desc`; and `start`-based paging in clamped
steps. `rows` SHALL be clamped to 1..25 per request. Facet counts SHALL be
requested via `facet.field` (URL-encoded JSON list) with
`facet.limit`/`facet.mincount=1` and surfaced with their human titles from
`search_facets`.

#### Scenario: Facet request carries counts

- **WHEN** facets are requested for a query
- **THEN** the answer includes res_format/groups/organization facet lists
  with label, raw facet value and count (e.g. CSV = 241 for "fahrrad")

#### Scenario: Facet filter narrows

- **WHEN** the CSV facet chip is active for "fahrrad"
- **THEN** the request carries
  `fq=res_format:http://publications.europa.eu/resource/authority/file-type/CSV`
  and the hit count drops accordingly (440 → 241 live-verified with the URI
  form; the bare label form matches a differently indexed 16)

#### Scenario: Sort by recency

- **WHEN** sort "newest" is selected
- **THEN** the request carries `sort=metadata_created desc` and the first
  result is not older than any later one

#### Scenario: Paging continues

- **WHEN** page 2 is requested with rows=25
- **THEN** the request carries `start=25` and results continue past the
  first page

### Requirement: Live result contract

Live govdata results SHALL map to the established result fields: `portal`
("govdata"), `package` (dataset name), `title`, `notes` (truncated),
`url` (a downloadable resource link — first resource with access_url or
download_url; null when the dataset has none), `mimetype` (resource format
label; null when unset), `group` (top-level group label), `license`,
plus `dataset_id` (dataset uuid). Every live result SHALL carry
`search: "portal-live"` so the UI can distinguish it from DB-served results,
and the answer SHALL carry the total hit count (`total`). No DB table is
read or written by this path.

#### Scenario: Live result shape

- **WHEN** a live search returns datasets
- **THEN** each result carries portal/package/title/notes/url/mimetype/
  license/dataset_id/search="portal-live", and total matches the API count

#### Scenario: Dataset without downloadable resource

- **WHEN** a hit's resources contain no access_url/download_url
- **THEN** url is null and mimetype null; the result still appears

#### Scenario: No DB involvement

- **WHEN** the live search answers any request
- **THEN** no query touches the Postgres corpus or agentSearch.php

### Requirement: Client-side spatial (bbox) filter

The live search SHALL support georeferenced filtering by a client-side
bounding box (west, south, east, north): when a bbox is active, the search
fetches a bounded page set (configurable pages × 25 rows, default 5 pages)
from the top of the relevance/latest order and keeps only datasets whose
`spatial` extra (GeoJSON: Point, Polygon, MultiPolygon; serialized JSON)
geometry intersects the box — computed from the geometry's own bounding box
locally, no server query. Records without a `spatial` extra SHALL be
excluded while a bbox filter is active. The answer SHALL state the filter
was applied within the fetched pages (page count) so the recall boundary is
honest, and the hit count SHALL be the locally filtered count (not the API
count).

#### Scenario: Local bbox narrows a topical query

- **WHEN** the query "fahrrad" runs with bbox around Karlsruhe
  (8.30,48.95,8.48,49.10) and pages=5
- **THEN** only datasets with GeoJSON in `spatial` intersecting the box are
  returned, and the answer names the fetched page count

#### Scenario: Geometry without spatial extra

- **WHEN** a fetched dataset has no `spatial` extra
- **THEN** it is dropped from the bbox-filtered result (not counted as a hit)

#### Scenario: Spatial filter is honest about recall

- **WHEN** a bbox-filtered search returns results
- **THEN** the response marks the filter as page-bounded ("gefiltert
  innerhalb der ersten N Seiten") rather than promising full-catalog recall

#### Scenario: No bbox, no local filtering

- **WHEN** the search runs without a bbox
- **THEN** no spatial parsing happens and the API hit count is reported as
  total

### Requirement: Live search failure is explicit

When the GovData API is unreachable, times out (config-bounded), or answers
non-JSON/success:false, the live search SHALL surface an explicit error
state naming the cause — never a silent empty result list or a DB fallback.

#### Scenario: API down

- **WHEN** ckan.govdata.de refuses connections
- **THEN** the search answers with an error message naming the API and no
  results are fabricated

#### Scenario: No graceful degradation to DB

- **WHEN** the live scope errors
- **THEN** the DB corpus search is not used as a fallback (scopes are
  distinct by design)
