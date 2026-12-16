# Spec Delta

## ADDED Requirements

### Requirement: Duplicate-group association
The index SHALL link documents that carry the same resource identity
(resource `name` + `url`, the identity the stable document ids derive from)
via a dedicated association: each distinct resource identity forms one
`dup_groups` row and its member documents reference it from
`datasets.dup_group_id`. More than two copies across portals SHALL be
supported by the shared group row. The association SHALL be recomputed
idempotently by crawls/syncs — a document joining or leaving an identity
group updates the membership without deleting or re-pointing any document.

#### Scenario: Same resource linked from two portals
- **WHEN** a resource with identical name and url exists under bw and is crawled again from readi
- **THEN** both documents reference the same dup_groups row and neither is deleted, re-pointed or skipped

#### Scenario: Three-way copy
- **WHEN** ka-tp, bw and readi each carry one document of the same resource identity
- **THEN** all three documents share one dup_groups row

#### Scenario: Identity leaves the group
- **WHEN** the sole remaining member of a dup group is deleted (e.g. pruned)
- **THEN** the group row is cleaned up and other groups are untouched

### Requirement: Live-portal crawler
The repository SHALL provide a PHP CLI crawler under `tools/` that fills
the search index directly from a CKAN portal's API — paging
`package_search` results (bounded page size, streaming pages) instead of
one request per package — and SHALL NOT download any resource file. The
crawler SHALL reuse the corpus mapping and classification of the import
tooling (unchanged rows refresh metadata without re-embedding, only
new/changed rows re-embed) so repeated crawls stay cheap. Portal urls
SHALL come from a committed-example/deployment config section with CLI
overrides; each crawl stamps `crawled_at` for its portal batch.
Collective portals SHALL map their member cities to the `location`
column from the dataset's CKAN organization (title patterns like
"Stadt X"/"Landkreis X"/"Gemeinde X", slug-prefix fallback;
cross-city buckets like Städteübergreifende Daten stay NULL). The
ka-tp crawl SHALL keep its owner-review specifics: skip package
`3d-gebaudemodell-der-stadt-karlsruhe` and store ArcGIS/geoportal query
URLs verbatim (download-only fixes of the reference scripts — mirror
filenames, web5→web6, ArcGIS referer — do not apply). WFS export URLs
without a derived mimetype SHALL be probed with their `outputFormat=json`
variant at crawl time (one-feature request); when the probe succeeds, the
MIMETYPE SHALL be set per body shape (FeatureCollection → `geojson`,
otherwise `json`) AND the stored URL SHALL be rewritten to the json
variant — the stored link must deliver the stored format; failing probes
leave url and mimetype untouched.

#### Scenario: Readi corpus filled in one crawl
- **WHEN** the crawler runs for the readi portal (201 datasets)
- **THEN** its resources are mapped into the index with portal `readi`, license normalization and harvest timestamps, in a bounded number of HTTP requests (pages, not per-dataset calls)

#### Scenario: Member cities map to location columns
- **WHEN** the readi crawl maps datasets from organizations "stadt-ettlingen", "stadt-rheinstetten" (title "Stadt Rheinstetten") and "stadteubergreifende-daten"
- **THEN** the rows carry location "ettlingen" and "rheinstetten" respectively, and the cross-city bucket stays NULL

#### Scenario: WFS csv export upgraded to geojson
- **WHEN** a crawled row carries a `service=WFS … outputFormat=csv` url and the json variant answers a FeatureCollection
- **THEN** the row stores mimetype `geojson` and its url rewritten to the json variant (document id follows the rewritten url); a body without FeatureCollection stores `json`, and a failing probe leaves the row unchanged

#### Scenario: Ka-tp crawl specifics honored
- **WHEN** the crawled package is `3d-gebaudemodell-der-stadt-karlsruhe`
- **THEN** the crawler skips it; geoportal/geojson query URLs are stored with their parameters intact

#### Scenario: Repeat crawl is cheap
- **WHEN** the crawler runs twice over an unchanged portal
- **THEN** the second run refreshes crawl stamps/metadata only and makes no embedding calls

### Requirement: Duplicate context in search results
Search results SHALL include `dup_count` (int or null): the number of other
documents sharing the result's duplicate identity — null when the document
is not associated with a duplicate group. The key SHALL always be present
and SHALL ride the existing bounded response surface.

#### Scenario: Copied resource shows its copies
- **WHEN** a search surfaces a doc whose resource identity exists under bw and readi
- **THEN** each of the results carries `dup_count = 1` (the other copy), while documents outside groups carry null

## MODIFIED Requirements

### Requirement: Bounded response contract preserved
The search endpoint SHALL keep its existing surface: JWT-gated POST, body
`{query, rows?, portal?, tags?}`, `rows` clamped to 1..25, and per-result
fields portal, package, title, notes (truncated), group, mimetype, url —
where `mimetype` carries the format/type string of the harvest's `url`
column, `url` carries the actual resource link (the harvest's `file`
column), and `notes` carries the combined `notes_description` text; the
misleading legacy `file` key is not returned. Results SHALL additionally
include `license` (license uri or null), `license_label` (label or null),
`location` (string or null), `geo` (jsonb value or null), `crawled_at`,
`date`, `latest` (ISO-8601 strings or null), `dataset_id` (dataset uuid or
null) and `dup_count` (int or null) — the keys are always present, null
when unset.

#### Scenario: rows clamped
- **WHEN** a client requests rows = 100
- **THEN** at most 25 results are returned

#### Scenario: Unauthenticated refused
- **WHEN** the request carries no valid JWT
- **THEN** the endpoint answers 401 without touching the database

#### Scenario: Metadata in results
- **WHEN** a search hits a ka-tp row (license mapped, crawl stamp 2026-03-17 12:00, location "karlsruhe")
- **THEN** the result carries license, license_label, location, geo, crawled_at, date, latest, dataset_id with the stored values

#### Scenario: Unset metadata is null
- **WHEN** a result's row has no license, location, geo or duplicate association
- **THEN** those result fields are JSON null (dup_count) / null (the rest), and the response remains a well-formed answer
