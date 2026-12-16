# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
