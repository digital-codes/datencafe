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
