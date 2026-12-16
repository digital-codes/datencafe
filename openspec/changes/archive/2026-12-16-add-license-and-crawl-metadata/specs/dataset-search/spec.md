# Spec Delta

## ADDED Requirements

### Requirement: Normalized license references
The index SHALL store each distinct non-empty harvest `license_id` string as
a row of a dedicated `licenses` table (identity id, unique uri, nullable
human-readable label) and reference it from `agent_docs.license_id`; rows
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

## MODIFIED Requirements

### Requirement: Offline index import tooling
The repository SHALL provide a command-line utility under `tools/` that
fills the Postgres search index from either (a) the existing flat store
(`vectors.bin`, `meta.jsonl`, `dim.json`) without calling any embedding
endpoint, or (b) a harvest CSV/JSON of resource descriptions, re-embedding
via the configured `[LOCAL]`/`[REMOTE]` embedding endpoint. The utility
SHALL create tables and indexes idempotently — including the `licenses`
table, the provenance columns and the `notes_description` rename — and map
license, harvest timestamps, location/geo and the combined corpus text into
the columns; legacy sources without these keys import with NULLs. It SHALL
upsert in batches keyed by a stable document id and SHALL run against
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

### Requirement: Bounded response contract preserved
The search endpoint SHALL keep its existing surface: JWT-gated POST, body
`{query, rows?, portal?, tags?}`, `rows` clamped to 1..25, and per-result
fields portal, package, title, notes (truncated), group, mimetype, url —
where `mimetype` carries the format/type string of the harvest's `url`
column, `url` carries the actual resource link (the harvest's `file`
column), and `notes` carries the combined `notes_description` text; the
misleading legacy `file` key is not returned. Results SHALL additionally
include `license` (license uri or null), `license_label` (label or null),
`location` (string or null), `geo` (jsonb value or null) and `crawled_at`,
`date`, `latest` (ISO-8601 strings or null) — the keys are always present,
null when unset.

#### Scenario: rows clamped
- **WHEN** a client requests rows = 100
- **THEN** at most 25 results are returned

#### Scenario: Unauthenticated refused
- **WHEN** the request carries no valid JWT
- **THEN** the endpoint answers 401 without touching the database

#### Scenario: Metadata in results
- **WHEN** a search hits a ka-tp row (license mapped, crawl stamp 2026-03-17 12:00, location "karlsruhe")
- **THEN** the result carries license, license_label, location, geo, crawled_at, date, latest with the stored values

#### Scenario: Unset metadata is null
- **WHEN** a result's row has no license, location or geo
- **THEN** those result fields are JSON null, and the response remains a well-formed answer

