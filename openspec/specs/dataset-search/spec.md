# dataset-search Specification

## Purpose

Server-side semantic dataset search: one Postgres-backed hybrid query that
ranks the harvested corpus by embedding similarity (pgvector) and fuzzy text
similarity (pg_trgm) with deployment-configurable relevance weights, served
by the same-origin PHP layer, plus the offline tooling that fills the index.

## Requirements

### Requirement: Hybrid ranking by vector and trigram similarity
The semantic dataset search SHALL rank documents by a combined relevance
score of (a) cosine similarity between the query embedding and the document
embedding and (b) pg_trgm similarity between the query text and the
document title/notes. The score SHALL be `wv*vectorSim + wt*trigramSim`
normalized by `(wv + wt)`, with `vectorWeight`/`trigramWeight` read from the
deployment config so each signal's importance is individually configurable.

#### Scenario: Weights honored
- **WHEN** the deployment configures trigramWeight = 0.8 and vectorWeight = 0.7
- **THEN** each result's overall score equals (0.8*trigramSim + 0.7*vectorSim) / 1.5

#### Scenario: Lexical match without embedding hit
- **WHEN** a query term appears in a document title whose embedding similarity is low
- **THEN** that document can still surface prominently via its trigram component

#### Scenario: Component scores exposed
- **WHEN** a search returns results
- **THEN** each result carries the overall score plus its vector and trigram component scores

### Requirement: Database configuration in config.ini
The search backend SHALL take its Postgres connection from the deployment
`config.ini` `[DB]` section: `dbname`, `dbuser`, `dbpass`, with optional
`dbhost`/`dbport` (defaults 127.0.0.1:5432). It SHALL be resolved through
the existing basedir config path (like the other server config) and SHALL
never be committed or shipped to the client.

#### Scenario: Credentials via [DB]
- **WHEN** config.ini defines [DB] dbname/dbuser/dbpass
- **THEN** the search endpoint connects with exactly these credentials

#### Scenario: Configuration hygiene
- **WHEN** the repository is inspected
- **THEN** config.ini.example documents the [DB] keys while the real config.ini stays out of the repository

### Requirement: Postgres-only backend with clear failure
Postgres SHALL be the only semantic search backend; no former HTTP search
service SHALL be consulted at runtime. When the database is unreachable,
unconfigured, or errors mid-query, the search endpoint SHALL answer with an
HTTP 5xx status and a JSON error body — never silent empty results — so the
client can apply its existing keyword-search fallback.

#### Scenario: DB unreachable
- **WHEN** Postgres refuses connections and a semantic search is requested
- **THEN** the endpoint answers 502 with status "error" and a descriptive message

#### Scenario: DB section missing
- **WHEN** [DB] is absent or incomplete in the deployment config
- **THEN** the endpoint answers 500 with status "error" naming the missing configuration

#### Scenario: No legacy service calls
- **WHEN** the search endpoint handles a request in any state
- **THEN** it never POSTs to the former Python flat search service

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

### Requirement: Dataset detail lists every resource

The `get_dataset` answer SHALL present the parent dataset's data
resources in a compact generic contract supporting ANY resource count:
one line per resource (title, format, url), bounded by COUNT per numeric
page (never truncated mid-text), stating the total and the page window,
with a numeric offset for later pages in dataset order. Every served url
stays registered provenance; no resource count is quoted verbatim in
descriptions, prompts or harness messages.

#### Scenario: A multi-file dataset lists all of its resources
- **WHEN** a dataset carries 12 downloadable CSV resources
- **THEN** `get_dataset` answers with all 12 distributions (title,
  format, url), not a truncated prefix

#### Scenario: The bound stays visible for oversized datasets
- **WHEN** a dataset carries more than 25 downloadable resources
- **THEN** the answer carries the first 25 entries in dataset order
  (bounded response surface, planning still deterministic within the
  bound)

### Requirement: Offline index import tooling
The repository SHALL provide a command-line utility under `tools/` that
fills the Postgres search index from either (a) the existing flat store
(`vectors.bin`, `meta.jsonl`, `dim.json`) without calling any embedding
endpoint, or (b) a harvest CSV/JSON of resource descriptions, re-embedding
via the configured `[LOCAL]`/`[REMOTE]` embedding endpoint — with an
optional incremental sync mode (`--sync`, see the sync requirement). The
utility SHALL create tables and indexes idempotently — including the
`licenses` table and the provenance columns — and map license, resource
`name`/uuid, harvest timestamps, location/geo and the combined corpus text
into the columns; legacy sources without these keys import with NULLs. It
SHALL upsert in batches keyed by a stable document id and SHALL run against
PostgreSQL 15.

#### Scenario: Import existing vectors.bin
- **WHEN** the utility runs with --from-bin pointing at a store directory
- **THEN** all vectors and metadata are loaded into the database unchanged, no embedding endpoint is called, and the new columns stay NULL (legacy meta carries none)

#### Scenario: Rebuild from resource descriptions
- **WHEN** the utility runs with --csv/--json and a configured embedding endpoint
- **THEN** `title\nnotes_description\ngroup` texts are embedded in bounded batches and upserted, with license, timestamps, location and geo mapped per the corpus rules

#### Scenario: Idempotent re-run
- **WHEN** the same source is imported twice
- **THEN** rows are replaced by their stable document id with no duplicates

#### Scenario: PostgreSQL 15 compatibility
- **WHEN** the schema and index statements run on PostgreSQL 15
- **THEN** they succeed without using any newer-version features

#### Scenario: Tooling resolves both php endpoint layouts
- **WHEN** a `tools/` corpus CLI or script loads shared php-endpoint
  code or the deployment `config.ini` (via basedir.txt)
- **THEN** it resolves the endpoints dir as `php/` FIRST (the SERVER
  layout: the deployed bundle lives as `<root>/php`, sibling of
  `tools/`) and falls back to `public/php/` (the repo dev layout), and
  the same dual resolution applies to `basedir.txt` — deployment
  `config.ini` is always defined via basedir.txt's directory; a bare
  config.ini path is never a spec'd fallback

### Requirement: Normalized license references
The index SHALL store each distinct non-empty harvest `license_id` string as
a row of a dedicated `licenses` table (identity id, unique uri, nullable
human-readable label) and reference it from `datasets.license_id`; rows
with an empty harvest license SHALL reference no license. Imports SHALL
upsert license rows by uri — reusing an existing row instead of creating
duplicates — and SHALL never fail on unknown license strings.

#### Scenario: License mapped on import
- **WHEN** a harvest row carries `license_id = http://dcat-ap.de/def/licenses/cc-by/4.0`
- **THEN** the document references a licenses row with that uri, and a second occurrence of the same uri reuses the same row

#### Scenario: Empty license stays null
- **WHEN** a harvest row carries an empty `license_id`
- **THEN** the document's license reference is NULL

#### Scenario: Label for known licenses
- **WHEN** a licenses row is created for a dcat-ap.de or dl-de license uri
- **THEN** it carries a human-readable label (e.g. "CC BY 4.0"); an unknown uri gets a NULL label

### Requirement: Harvest and crawl provenance columns
The index SHALL store per document: `crawled_at` (the portal-crawl datetime,
given per import batch via a CLI option), `date` and `latest` (the harvest's
absolute timestamps — epoch milliseconds in JSON sources, UTC datetime
strings in CSV sources, non-numeric values map to NULL), `location` (a batch
default, overridable per row) as a nullable string, and `geo` as a nullable
jsonb column filled from a per-row `geo` value when present. All three time
columns SHALL be stored as absolute instants.

#### Scenario: Batch crawl time stamped
- **WHEN** an import runs with the crawl datetime "2026-10-29 17:34" (Europe/Berlin)
- **THEN** every document of that import carries crawled_at = 2026-10-29T17:34:00+01:00

#### Scenario: Existing rows keep their batch stamp
- **WHEN** documents imported with a 2026-03-17 12:00 crawl stamp coexist with documents of a 2026-10-29 17:34 import
- **THEN** each document reports the crawl stamp of its own import batch

#### Scenario: Harvest timestamps mapped
- **WHEN** a JSON row has `date = 1776325478772` and `latest = 1791359878319`
- **THEN** the document stores the corresponding absolute instants
  (2026-04-16T07:44:38.772Z and 2026-10-07T07:57:58.319Z)

#### Scenario: Location and geo passthrough
- **WHEN** an import sets a batch location and a row carries `geo`
- **THEN** the document stores the batch location (or the row's own location when the row provides one) and the row's geo as jsonb, unchanged; absent values store NULL

### Requirement: Combined notes_description corpus text
The corpus text column SHALL be `notes_description` (renamed from `notes`)
holding the harvest `notes` and `description` combined: when both are
non-empty and differ, `notes + "\n" + description`; otherwise whichever is
filled. The embedding input SHALL be `title\nnotes_description\ngroup`
(1500-char cap). The rename SHALL be applied idempotently to an existing
index without losing stored text.

#### Scenario: Description adds context
- **WHEN** a row has notes "Der Datensatz enth\u00e4lt \u2026" and description "Download als GML"
- **THEN** notes_description contains both texts, notes first, and the embedded text includes both

#### Scenario: Identical texts stored once
- **WHEN** a row carries notes equal to description
- **THEN** notes_description contains that text once

#### Scenario: Re-import rebuilds the combined text
- **WHEN** an existing portal is re-imported after the rename
- **THEN** its documents are replaced (same ids) with freshly embedded vectors built from the combined text and the new mapping

### Requirement: Portal row deletion tooling
The import utility SHALL provide an embedding-free mode that deletes all
documents of one portal id, SHALL report the deleted count, and SHALL leave
documents of other portals untouched. Deletion SHALL require no embedding
endpoint configuration and SHALL run no pgvector/pg_trgm extension checks —
only the [DB] configuration and the target table are needed.

#### Scenario: Govdata removed, ka-tp preserved
- **WHEN** the deletion mode runs for portal govdata on a corpus of 495,727 govdata + 786 ka-tp rows
- **THEN** exactly the 495,727 govdata rows are gone and every ka-tp row remains

#### Scenario: No embedding calls
- **WHEN** the deletion mode runs without any [LOCAL]/[REMOTE] embedding endpoint configured
- **THEN** deletion succeeds and no embedding request is made

### Requirement: Stable content-derived document identity
The document id SHALL be derived from stable content, not row position:
`<portal>:<package>:<key>` where `key` is derived from the harvest row's
resource `name` and `url` (verified unique per row across portals). Rows
tied on package+name+url SHALL resolve via their descriptive bundle
(description/notes, created, last_modified) — never sequence numbers,
and never depending on row order. When a harvest row provides the CKAN
resource uuid, the importer SHALL use it as the identity instead (stored in
a nullable `rid` column). Ids SHALL survive reorderings and mid-package
insertions in fresh harvests; period- or variant-selection relies on the
stored `date`/`latest`/text columns, not on the id.

#### Scenario: Insertion does not shift identities
- **WHEN** a fresh harvest inserts a new resource in the middle of a package
- **THEN** all other documents of that package keep their ids and classification

#### Scenario: Tied rows separate descriptively
- **WHEN** a portal repeats one distribution link with differing notes/created values (govdata station rows)
- **THEN** each tied row gets a distinct stable id derived from its descriptive bundle, without any row-order dependency

#### Scenario: Resource uuid wins when present
- **WHEN** a harvest row carries a resource uuid in `rid`
- **THEN** the document id is derived from it and the uid is stored

### Requirement: Incremental sync mode
The import utility SHALL provide a sync mode (`--sync` on a `--csv`/`--json`
import) that classifies each harvested row against the stored corpus per
portal by comparing a metadata fingerprint (title, notes_description,
mimetype, url, license, date/latest, name — provenance columns excluded);
it SHALL skip embedding for unchanged rows (still refreshing provenance
columns such as `crawled_at`), re-embed only new and changed rows, report
the counts of unchanged/changed/new/gone, and list rows gone from the
harvest. Deleting gone rows SHALL happen only on explicit opt-in (`--prune`)
and SHALL never touch other portals.

#### Scenario: Unchanged rows skip the embedding endpoint
- **WHEN** a sync import runs over a fresh harvest identical to the stored corpus
- **THEN** no embedding request is made, the corpus row count is unchanged, and `crawled_at` reflects the new batch

#### Scenario: Changed row re-embeds in place
- **WHEN** one harvested row's fingerprint differs from its stored document
- **THEN** exactly that document is re-embedded and updated under its existing id

#### Scenario: New and gone rows reported
- **WHEN** the fresh harvest adds one resource and drops another
- **THEN** the report names 1 new and 1 gone row, and without `--prune` the gone row's document remains

#### Scenario: Prune is opt-in
- **WHEN** a sync import runs with `--prune` and the harvested portal has 1 gone row
- **THEN** exactly that document is deleted and other portals are untouched

### Requirement: Legacy re-key migration
The first sync run over a corpus stored with positional ids
(`<portal>:<package>:<rowidx>`) SHALL re-key documents to the stable
identity and copy the stored embedding when the fingerprint matches —
without any embedding endpoint call and without losing rows.

#### Scenario: Re-key without re-embed
- **WHEN** the sync mode first runs on an existing ka-tp/bw corpus
- **THEN** every document is re-keyed, embeddings are carried over, the row count is unchanged, and no embedding request is made for unchanged rows

#### Scenario: No rows lost on rekey
- **WHEN** the stored corpus holds 786 ka-tp + 9,982 bw documents
- **THEN** after the re-key the same document count is present under the new id scheme

### Requirement: Dataset id stored and exposed for update checks
The index SHALL store the CKAN **dataset uuid** of each harvested row in a
nullable `dataset_id` column (the harvest's `id` value; allocated once per
package, so distributions of one dataset share it; flat-store imports and
legacy sources carry NULL). Search results SHALL include the stored value as
a `dataset_id` key (always present, null when unset), so the agent can check
a surfaced dataset for updates against the live portal via `package_show`
by id.

#### Scenario: Dataset uuid mapped on import
- **WHEN** a ka-tp/bw/govdata harvest row is imported
- **THEN** its document stores the harvest's dataset uuid and distributions of one dataset share the same value

#### Scenario: Update check by id after search
- **WHEN** a search result carries a non-null `dataset_id`
- **THEN** a client can query the live portal's `package_show?id=<dataset_id>` using exactly that value with no name guessing

#### Scenario: Legacy rows expose null
- **WHEN** a search hits a document imported without dataset uuid information
- **THEN** its `dataset_id` result key is present and null, and the response stays well-formed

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

### Requirement: Candidate pool on large corpora
On large corpora the backend SHALL rank over a vector-ANN candidate pool
(HNSW, at least 200 candidates or 10x the requested rows) instead of a
full scan, so interactive latency holds; the combined vector+trigram
score is computed within that pool.

#### Scenario: Govdata-scale latency
- **WHEN** the corpus holds ~500k documents and a hybrid search is requested
- **THEN** the endpoint answers in seconds (HNSW pool + pool rerank, not a full-scan trigram pass)

### Requirement: Portal word blacklist
The backend SHALL support a committed per-portal word blacklist (portal
name, base url, case-insensitive words) and SHALL exclude blacklisted
query words from the trigram signal for that portal's search; a request
without portal scope SHALL apply the union of all configured lists. A
missing or unreadable blacklist file SHALL never fail the search.

#### Scenario: Generic word neutralized
- **WHEN** the ka-tp blacklist contains "karlsruhe" and the query is "Schulen Karlsruhe"
- **THEN** rows matching only "Karlsruhe" get no trigram contribution while rows matching "Schulen" rank

#### Scenario: Blacklisted-only query
- **WHEN** every query word is blacklisted for the scoped portal
- **THEN** the trigram score is 0 for all results and ranking falls back to the vector signal

#### Scenario: Blacklist file absent
- **WHEN** blacklist.json is missing or invalid
- **THEN** the endpoint still answers normally (no word is excluded)

### Requirement: Facet filter parameters on hybrid search
The search endpoint SHALL accept, alongside the existing `query`, `rows`,
`tags` and `portal` (single id, unchanged), the additional filter fields
`portals` (array of portal ids), `locations`, `groups` and `packages`
(arrays of strings). Every provided filter SHALL be applied as a hard
WHERE condition both inside the ANN candidate-pool subquery and in the
outer rerank query; array members OR-join within one field and different
fields AND-join. The combined `portal` field AND-joins with `portals`.
Unknown/empty values SHALL contribute no condition, malformed input SHALL
answer 400 with a JSON error — never silently ignored results.

#### Scenario: Location filter narrows the corpus
- **WHEN** a hybrid query for "Kindergarten" runs with locations =
  ["karlsruhe"] on the dcaf corpus (bw 9,982 / ka-tp 788 / readi 540)
- **THEN** only documents whose location column equals "karlsruhe"
  (across all portals) can appear, and results from other locations are
  excluded even at high vector similarity

#### Scenario: Cross-field AND, within-field OR
- **WHEN** a search carries groups = ["edu", "envi"] and locations =
  ["karlsruhe", "bruchsal"]
- **THEN** every result has group edu or envi AND location karlsruhe or
  bruchsal

#### Scenario: Legacy clients unaffected
- **WHEN** a request carries only the pre-existing fields {query, rows,
  portal, tags}
- **THEN** the endpoint behaves exactly as before the change

#### Scenario: Malformed filter refused
- **WHEN** `groups` is a string instead of an array, or a filter array
  holds a non-string element
- **THEN** the endpoint answers 400 with status "error" naming the field
  before touching the database

### Requirement: Facet metadata with own-dimension exclusion
The endpoint SHALL support facet metadata in the same POST when the
request sets `facets: true`, returning for the fields portal, location
and group the distinct values present under the active filters with their
document counts. Each facet's counts SHALL honor all other active filter
fields but SHALL exclude the facet's own dimension (a location facet
still lists cities when a city is already selected). Values with zero
matching documents SHALL not be listed; each facet array SHALL be capped
(committed default 20 entries, count-ordered desc, name asc on ties) and
each entry SHALL carry the display count.

#### Scenario: Counts honor other filters
- **WHEN** the corpus is bw 9,982 / ka-tp 788 / readi 540 and facets run
  with groups = ["gove"]
- **THEN** the portal facet counts only documents of group gove
  (e.g. best-match portal totals below those full numbers), never the
  unfiltered corpus totals

#### Scenario: Own dimension stays visible
- **WHEN** locations = ["karlsruhe"] is active and facets are requested
- **THEN** the location facet still lists karlsruhe, bruchsal, ettlingen,
  rastatt, rheinstetten, baden-baden, bretten, stutensee with counts
  under the remaining filters (portal, groups), including karlsruhe

#### Scenario: Facets independent of query text
- **WHEN** two searches with different query texts but equal filters
  request facets
- **THEN** the facet arrays are identical (facet counts derive from the
  filtered corpus, not from the vector/trigram ranking) — the ranking
  itself stays query-dependent

### Requirement: Package facet as bounded typeahead
Because the corpus carries 2,361 distinct package values, the package
facet SHALL NOT be listed as a chip-value array; instead a package facet
mode SHALL resolve package names matching a provided word or prefix via
pg_trgm word similarity over the package column under the remaining
active filters, returning at most 10 entries (value + count + one
representative title). An empty or missing match string SHALL yield an
empty array, never an unbounded listing.

#### Scenario: Typeahead on a partial name
- **WHEN** the package facet runs with match "mobidata"
- **THEN** at most 10 package values containing/fuzzy-matching "mobidata"
  return, each with its document count under the other active filters

#### Scenario: No unbounded package listing
- **WHEN** the package facet runs without a match string
- **THEN** the response carries an empty packages facet array and the
  query stays cheap (no GROUP BY over 2,361+ values)

### Requirement: Facet-supporting indexes
The backend SHALL create b-tree indexes on `datasets.portal`,
`datasets.location` and `datasets.group_name` (applied idempotently by
the shared schema routine) so facet count queries scan only the filtered
partition should a corpus scale far beyond today's dcaf (11,310 rows;
the former 495k govdata corpus was dropped 2026-12-15 for its size).
Facet queries SHALL be simple GROUP BY aggregations over those columns
plus the filter conditions.

#### Scenario: Facet latency at scale
- **WHEN** facets are computed on a corpus grown to ~500k rows with a
  portal filter
- **THEN** the facet query uses the index (index scan on portal +
  grouped aggregation) rather than a full-table scan of every facet
  dimension

### Requirement: Related-dataset endpoint
A new JWT-gated POST endpoint (same-origin PHP layer, same auth tiering
and `[DB]` connection resolution as the search endpoint) SHALL return
related documents for a seed document id returned by a previous search:
mode `siblings` (other resources of the same CKAN dataset — same
`dataset_id`, else same portal+package — ranked by cosine distance to the
seed's stored embedding), mode `similar` (nearest embedding neighbors
with cosine similarity at or above a deployment-configurable minimum —
`[SEARCH] relatedMinSimilarity`, committed default 0.55 — excluding
documents of the same dataset and of the seed's duplicate group), and
mode `equivalents` (documents sharing the seed's resource identity via
`dup_groups`, plus title twins — pg_trgm title similarity at or above a
committed threshold — in a different portal or a different location,
best match per portal+location combination). Every mode SHALL return the
search-result field shape (incl. license, location, dataset_id,
dup_count) plus `related` (the mode) and `related_score`; `rows` is
clamped 1..6. A missing/unresolvable seed doc id SHALL answer 404 with a
JSON error; an unreachable database SHALL answer 502 like the search
endpoint.

#### Scenario: Siblings expose complementary resources
- **WHEN** the seed is one resource of a dataset that also offers a map
  preview and a CSV export (multiple rows sharing one dataset_id)
- **THEN** siblings returns those other resources ranked by topical
  proximity to the seed, each carrying its own mimetype and url

#### Scenario: Similar is not a duplicate
- **WHEN** similar runs for a seed whose resource is copy-linked to
  another portal via dup_groups
- **THEN** the duplicate copy is excluded from the similar list (it is
  reported by equivalents), and every similar result meets or exceeds
  the configured minimum similarity

#### Scenario: Equivalents find the other city
- **WHEN** the equivalents mode runs for a readi seed with location
  "karlsruhe" while a bw document carries a matching title for another
  location
- **THEN** the other location's best-matching document is returned
  (one per portal+location), marked with its portal, location and
  title-similarity score; when the corpus holds an exact dup-group copy,
  it is included and marked via dup_count

#### Scenario: Seed missing
- **WHEN** the request names a document id that is not stored
- **THEN** the endpoint answers 404 with status "error" naming the id

### Requirement: Area filters interplay with similarity modes
Related modes SHALL respect the active area context of the seed
(portal/location/group/package filters MAY scope a related query when the
request passes them): similarity modes without such context correlations
SHALL NOT silently ignore area filters — an area filter that would
exclude the seed document itself SHALL be refused with 400. The endpoint
SHALL default to no area filter (relations may cross portals and
locations), because recommending cross-location matches is a primary
purpose.

#### Scenario: Contradictory area filter refused
- **WHEN** a siblings request carries locations = ["bruchsal"] but the
  seed document's location is "karlsruhe"
- **THEN** the endpoint answers 400 naming the contradiction instead of
  returning an empty or wrong set

#### Scenario: Cross-portal recommendation default
- **WHEN** a similar request passes no area filter
- **THEN** results may come from any of the three portals (bw, ka-tp,
  readi) — no implicit portal scoping is applied

### Requirement: Destatis live portal registry

The dataset template SHALL carry a `destatis` portal entry with
`type: "genesis"` and the ABSOLUTE API base
`https://genesis.destatis.de/genesisWS/rest/2020`, so the portal
dispatcher can route it regardless of API host/redirect behavior of the
web host (`www-genesis.destatis.de` 307-redirects to
`genesis.destatis.de` — verified).

#### Scenario: Portal entry resolves

- **WHEN** a search addresses `portal: "destatis"`
- **THEN** requests go to `genesis.destatis.de/genesisWS/rest/2020/...`
  (never to the redirecting `www-` web host)

### Requirement: Anonymous live term search (find/find)

A `search_datasets` call scoped to the destatis portal SHALL issue a
POST with `application/x-www-form-urlencoded` body (the API answers
415 on JSON bodies — verified) to `find/find` with
`term`/`category`/`pagelength`/`language=de` and NO credentials —
find/find is the only anonymous-open service of the REST API (all
other families answer Code 15 without header credentials). The search
SHALL run browser-direct with a same-origin PHP-proxy fallback where
that proxy exists — identical to the cross-origin read-stack pattern
(CORS origin echo verified in design.md).

#### Scenario: Term search returns table hits

- **WHEN** the search runs for term "Verbraucherpreisindex",
  category "Tabellen"
- **THEN** 200 + `Status.Code 0` and `Tables` rows shaped
  `{Code, Content, Time, Valid}` arrive (e.g. `61111-0001`,
  "Verbraucherpreisindex: Deutschland, Jahre")

#### Scenario: Category scoping

- **WHEN** category "Statistiken" is requested
- **THEN** the `Statistics` array fills (e.g. `61111`,
  "Verbraucherpreisindex für Deutschland") while the other object
  arrays stay null
- **AND** the tool offers `Tabellen` (default) and `Statistiken` only —
  verified: `Zeitreihen` returns Code 0 but empty arrays for probed
  terms and `Variablen` triggers Code 22 ("KATEGORIE … angepasst")

#### Scenario: API warning is not an error

- **WHEN** the API answers with `Status.Type: "Warnung"` (Code 22)
- **THEN** the correction note rides the result (honest note), the
  rows stay usable, and no failure is raised

#### Scenario: Paging bound is honest

- **WHEN** a result count exceeds the requested `pagelength`
- **THEN** the result states a bound note ("weitere Treffer möglich —
  Suchbegriff eingrenzen"), because `find/find` ignores any `page`
  parameter (verified: page=25 returns the identical list) and no
  total-count service exists under `/rest/2020/`

#### Scenario: English corpus available

- **WHEN** `language: "en"` is passed
- **THEN** content arrives in English (e.g. "Turnover index in the
  service sector …") — the API echoes the requested language

### Requirement: Genesis live result contract

Genesis result rows SHALL carry
`{portal: "destatis", id: <table/statistic code>, datasetId, title,
time, valid, search: "genesis-live"}`. A bounded count field SHALL be
absent when the API provides no total; the UI trace badge falls back to
the returned row count (existing `N (live)` behavior). Provenance SHALL
be seeded only from URLs that actually appear in tool results —
genesis search rows carry NO resource url, so they never seed the
provenance registry.

#### Scenario: Live marker separates scopes

- **WHEN** genesis search results are returned
- **THEN** rows carry `search: "genesis-live"` (distinct from
  `search: "db"` and `search: "portal-live"`)

### Requirement: Server-gated data path (get_genesis_data)

The read-only agent tool `get_genesis_data` SHALL fetch one table by its
exact code (e.g. `61241-0001`) through the same-origin JWT-gated PHP
endpoint `public/php/genesisData.php`, which resolves the registered
GENESIS credentials through the SHARED domain gate library (config.ini
`[DOMAINS]` entry `genesis.destatis.de = userpass:GENESIS` reads the
`[GENESIS]` section) and sends them as HTTP headers `username`/`password`
to the gated API services. The bridge keeps NO disk cache: every gated
call downloads live, serialized under flock (the destatis policy
terminates >3 parallel requests).

The open loader variant `?service=json` SHALL answer a bare record array
derived from the destatis `data/tablefile` export format `ffcsv` —
delivered as a ZIP with exactly one CSV file: one JSON object per data row,
keyed by the ffcsv header tokens (`statistics_code`, `statistics_label`,
`time_code`, `time_label`, `time`, `N_variable_code`, `N_variable_label`,
`N_variable_attribute_code`, `N_variable_attribute_label`, …, `value`,
`value_unit`, `value_variable_code`, `value_variable_label`), with every
category label verbatim, cell values kept as delivered (decimal comma,
destatis NA markers), and the UTF-8 BOM of the CSV stripped. The former
wide `datencsv` normalization (title/head heuristics, Merkmal prefixing,
dedupe suffixes) is retired for this path; the gated preview (`data`),
`find` and `meta` passthroughs stay unchanged.

#### Scenario: Preview plus loader URL

- **WHEN** `get_genesis_data` runs for a valid table code
- **THEN** the answer contains a bounded preview (≤ 3 rows × ≤ 8
  columns, parsed from the `data/table` `Object.Content` CSV text),
  `rows`/`columns` counts, `loaderUrl` (the same-origin
  `php/genesisData.php` `service=json` variant) and `attribution` from
  the API `Copyright` line
- **AND** a subsequent `addNode` + `configureNode(url=…)` succeeds
  byte-for-byte, seeding the provenance registry with the loader URL

#### Scenario: Wide shape replaced by long format

- **WHEN** the loader URL returns a table
- **THEN** the record array holds one row per value in long format — a
  `time` cell plus one attribute code/label pair per classification
  variable — instead of one wide column per category
- **AND** a series over the years (e.g. one row per Bundesland per Jahr)
  is derived downstream by grouping on the label columns, not by reading
  wide columns

#### Scenario: Wide-Merkmal table keeps every column

- **WHEN** a table that the former wide export rendered as one column per
  value (e.g. 82111-0010, one `Bundesländer (…)` column per Land) is
  loaded via the `service=json` loader URL
- **THEN** the Bundesländer appear as their own label dimension: every
  data row carries the `Bundesländer` variable's attribute code and
  verbatim label (e.g. `Thüringen`) plus its own value, with one row per
  (Jahr, Land) — no value is dropped and no column-name suffixes are
  synthesized
- **AND** grouping the long rows on the label columns reproduces every
  series the wide table exposed (35-row/16-Land table answers the same
  information in long format)

#### Scenario: Category labels stay verbatim

- **WHEN** a table whose former `datencsv` export lost category labels
  (e.g. 63911-0005: Geschlecht Insgesamt/Männlich/Weiblich rendered only
  as column-instance suffixes) is loaded via the `service=json` loader
  URL
- **THEN** every data row carries the corresponding
  `N_variable_attribute_label` values verbatim (e.g. `weiblich`,
  `männlich`, `insgesamt`) alongside their codes, and no synthesized
  instance suffixes appear

#### Scenario: Loader ingestion without new node types

- **WHEN** a `loadjson` node is configured with the returned loader URL
- **THEN** the standard load stack ingests it (bare record array,
  `DcNode.fetchFile` pattern, `DataFrame(parsed)` record input) — no new
  node class and no loader change

#### Scenario: Live download on every gated call

- **WHEN** the same table code is requested twice
- **THEN** both calls run a real destatis download serialized under
  flock (the second waits at most 20 s or answers 503 "beschäftigt")
- **AND** no `genesis_cache` directory is created or read

#### Scenario: Anonymous caller on the gated path

- **WHEN** the PHP endpoint is called without a valid JWT or when the
  deployment carries no `[DOMAINS]` entry + `[GENESIS]` section (e.g.
  the static-site mode)
- **THEN** the tool result states the exact missing setup (login /
  deployment credentials) and nothing is changed — explicit failure
  with the fix named (invalid-action pattern)
- **AND** the endpoint never exposes the credentials in any response

### Requirement: Large-table time-window splitting

When destatis refuses a `data/tablefile` window (JSON body with
`Status.Code` 98, "Die Tabelle ist zu gross …"), the loader bridge SHALL
split the request along the time axis into `startyear`/`endyear`
windows, each under the ~40,000-value dialog limit, and SHALL answer one
concatenated long table. Window bisection SHALL repeat on refused
sub-windows; a single-year window that still refuses SHALL fail with an
explicit German error naming the table code and the value limit.

#### Scenario: Status-98 refusal triggers the split

- **WHEN** a table over the value limit (e.g. 61111-0006 10-Steller,
  2020+, ~57,000 values) is requested via the `service=json` loader URL
- **THEN** the bridge issues bounded year windows, each answers a ffcsv
  ZIP with the identical header row, and the loader answer is ONE record
  array holding the union of the window rows

#### Scenario: Merged windows are order-stable

- **WHEN** the answer assembles from several year windows
- **THEN** rows share the single ffcsv header and are sorted
  deterministically by `time` and then classifier code columns, so the
  row order does not depend on how many windows were needed

#### Scenario: Single-year overflow fails explicitly

- **WHEN** even a single calendar year of a table exceeds the value
  limit
- **THEN** the bridge answers an explicit German error naming the table
  code, the value limit and the job-queue hint, instead of an empty or
  truncated payload

#### Scenario: Record cap on oversized merged tables

- **WHEN** the concatenation of windows (or a single delivered window)
  would exceed the bridge's record cap (250,000 rows)
- **THEN** the bridge answers the explicit German record-cap error
  naming the cap and the smaller-table hint, never a crashed or
  truncated answer (multi-million-value tables are outside the
  teaching scope)

#### Scenario: Broken or oversized downloads answer verbosely

- **WHEN** a window answer is not a valid ZIP flatfile, a single
  delivered window exceeds the record cap before parsing, "keine
  Objekte" (Code 104) arrives on the primary request, or the bridge
  aborts mid-request (e.g. PHP memory limit)
- **THEN** the user receives an explicit German error naming the table
  code (and, where known, the window, the answer's byte size/ctype/
  head bytes or the reason) — never an empty or silent response
- **AND** a mid-request abort is flagged by the bridge itself as a
  verbose failure JSON (shutdown handler), not as a dropped connection

#### Scenario: Refusal without credentials stays explicit

- **WHEN** the deployment has no GENESIS credentials configured
- **THEN** the existing 503 "Konto nicht konfiguriert" behaviour for the
  gated path applies unchanged; the splitting logic never bypasses the
  credential gate

### Requirement: Honest failure, no cross-scope fallback

Genesis live calls SHALL NOT fall back to the indexed corpus (distinct
scopes, as for the GovData live path). Failures SHALL surface the API
`Status` code/content (e.g. Code 15 "nicht berechtigt …") mapped to a
German tool error naming the setup step, and `data` failures SHALL NOT
mask a successful earlier `find` result as if it were data.

#### Scenario: API outage is explicit

- **WHEN** `find/find` is unreachable during a genesis search
- **THEN** `search_datasets` fails with "GENESIS live search failed …"
  and the trace chip flips to the failure state — it does NOT return
  corpus rows

### Requirement: No catalog import, client read-only

The change SHALL NOT import GENESIS content into the search database
and SHALL NOT add write tools; the portal entry is read-only search +
download (same owner decision as for GovData).

#### Scenario: Read-only portal surface

- **WHEN** the tool manifests are built after this change
- **THEN** no write-capable GENESIS tool and no catalog-import step
  exists; the destatis portal contributes search and download only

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

### Requirement: Anonymous search path

The search endpoint SHALL accept search-only requests without a valid
JWT: missing or invalid credentials are served as anonymous searches
with the normal contract instead of 401. JWT-present requests keep
byte-identical behavior; every other endpoint (model relay, proxy,
genesis) keeps its JWT gate; facet body validation applies identically
to anonymous requests.

#### Scenario: Anonymous search succeeds
- **WHEN** a POST without any Authorization header sends a search body
  (query, rows, optional facet filters)
- **THEN** the endpoint answers the full search contract (results with
  all bounded metadata keys, facet object when requested) exactly like
  an authorized request

#### Scenario: Invalid credentials fall back to the public path
- **WHEN** a request carries a malformed or expired JWT plus a valid
  search body
- **THEN** the endpoint answers as an anonymous search (200) instead of
  401, treating the body as search-only

#### Scenario: Authorized requests unchanged
- **WHEN** a request carries a valid JWT
- **THEN** the answer is byte-identical to the pre-change behavior
  (page bounds, facet caps and metadata keys, no added note)

#### Scenario: Other endpoints stay JWT-gated
- **WHEN** an anonymous request hits the model relay or the proxy
  without credentials
- **THEN** it is refused 401 exactly as before; only the search
  endpoint answers publicly

#### Scenario: Facet validation applies anonymously
- **WHEN** an anonymous request sends malformed facet filters
- **THEN** the endpoint answers 400 before any embedding or database
  work, like an authorized malformed request

### Requirement: Anonymous rows bound

Anonymous requests SHALL be bounded by a deployment-configurable rows
cap (config `[SEARCH]`, default 25); a capped answer SHALL state the
bound via an explicit response note. Authorized requests are never
capped or annotated by it.

#### Scenario: Capped answer names the bound
- **WHEN** an anonymous request asks for more rows than the configured
  cap (default 25)
- **THEN** the answer returns at most the capped row count AND carries
  an explicit note naming the cap, so the client can state the bound

#### Scenario: Authorized answers untied from the cap
- **WHEN** an authorized request asks for more rows than the
  anonymous cap
- **THEN** the existing page bounds apply and no cap note is added

### Requirement: Hourly embedding budget for anonymous searches

Anonymous search requests SHALL stay under an hourly embedding budget
(config `[SEARCH] embHourlyCap`, default 100 per UTC clock hour, enforced
before the embedding call); over the budget answers 429 with an explicit
error. Valid-JWT clients SHALL keep unlimited embedding calls. The
facets-only bootstrap (no embedding) is unaffected. If the budget counter
cannot be maintained, anonymous searches fail closed with 503.

#### Scenario: Anonymous spend is bounded per hour
- **WHEN** anonymous searches exceed the configured hourly embedding cap
  within one UTC clock hour
- **THEN** the request over the budget answers 429 naming the limit
  before any embedding call, and the next hour resets the budget

#### Scenario: Logged-in clients are unlimited
- **WHEN** a request carries a valid JWT after the anonymous budget is
  exhausted
- **THEN** the search embeds and answers normally (no budget applies)

#### Scenario: Facets-only bootstrap skips the budget
- **WHEN** an facets-only request (no embedding call) runs
- **THEN** the budget counter neither gates nor increments

### Requirement: Structured-only searching

Corpus and live searches SHALL surface only loadable rows from the
shared structured-kinds constant (excludes `.txt` per owner decision).
The backend SHALL hard-restrict DB results to kind-matching rows (or
wfs/ArcGIS url markers); the client narrowing + echo are removed. The
GovData live scope applies the same OR-union unconditionally; Genesis
passes as before. No UI toggle exists.

#### Scenario: Server-side structured filter
- **WHEN** a corpus search runs (anonymous, authorized, agent-driven
  alike)
- **THEN** rows with pdf/html/empty mimetypes and no geo url markers
  never appear in the results, regardless of any client flags

#### Scenario: Kind set evolves with the loader family
- **WHEN** a new geo loader joins (e.g. wfs)
- **THEN** the shared kind constant extends (shapezip, wfs carried) and
  both the server filter and the picker mapping accept the stored
  mimetype

#### Scenario: Live scope narrows unconditionally
- **WHEN** the GovData (live) scope runs with a query
- **THEN** the request's fq carries the OR-union of the loader-backed
  format facets without any chip being set

#### Scenario: No structured echo remains
- **WHEN** a query matches rows that are all non-loadable
- **THEN** the empty result flows through the honest empty-state paths
  (no `structuredDropped` echo, no narrowing hint)

### Requirement: One-time geo mimetype migration

A one-time CLI migration (pgMimetypesFromUrl pattern) SHALL stamp the
geo kinds onto stored rows: `wfs` for service-only WFS urls, `geojson`
for ArcGIS FeatureServer/MapServer `N/query` rows — only where the
stored mimetype is empty or non-loadable; rewritten GetFeature export
links that already carry `geojson` stay untouched (they load via
LoadGeo). The run reports per-kind update counts and is idempotent.

#### Scenario: Service WFS urls gain the wfs kind
- **WHEN** the migration runs on a corpus containing a capabilities
  service url (no embedded layer/GetFeature marker)
- **THEN** the row's mimetype becomes `wfs` and the row becomes
  searchable/loadable via LoadWfs

#### Scenario: ArcGIS query rows gain geojson
- **WHEN** the migration meets a FeatureServer/MapServer
  `N/query?...f=geojson` url with a non-loadable mimetype
- **THEN** the mimetype becomes `geojson` (the endpoint answers
  FeatureCollections; LoadGeo ingests)

#### Scenario: Idempotent re-run
- **WHEN** the migration runs twice
- **THEN** the second run updates nothing (rows already carry the geo
  kinds) and reports zero changes

### Requirement: Crawler geo mimetype inference

The corpus crawler SHALL apply the same inference at harvest time:
service-only WFS urls carry mimetype `wfs`, ArcGIS FeatureServer/
MapServer query urls carry `geojson` — so newly crawled rows are
searchable without a migration; already-geojson GetFeature rewrite rows
(geofix) stay `geojson`.

#### Scenario: Crawled WFS capability rows typed
- **WHEN** a crawl meets a new service-only WFS url
- **THEN** the mapped row carries mimetype `wfs` before the sync engine
  classifies it

#### Scenario: Crawled ArcGIS query rows typed
- **WHEN** a crawl meets a FeatureServer/MapServer query url with no
  declared format
- **THEN** the mapped row carries mimetype `geojson`
