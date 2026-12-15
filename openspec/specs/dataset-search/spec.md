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
The search endpoint SHALL keep its existing surface: JWT-gated POST,
body `{query, rows?, portal?, tags?}`, `rows` clamped to 1..25,
and per-result fields portal, package, title, notes (truncated), group,
mimetype, url — where `mimetype` carries the format/type string of the
harvest's `url` column and `url` carries the actual resource link (the
harvest's `file` column); the misleading legacy `file` key is not
returned.

#### Scenario: rows clamped
- **WHEN** a client requests rows = 100
- **THEN** at most 25 results are returned

#### Scenario: Unauthenticated refused
- **WHEN** the request carries no valid JWT
- **THEN** the endpoint answers 401 without touching the database

### Requirement: Offline index import tooling
The repository SHALL provide a command-line utility under `tools/` that
fills the Postgres search index from either (a) the existing flat store
(`vectors.bin`, `meta.jsonl`, `dim.json`) without calling any embedding
endpoint, or (b) a harvest CSV of resource descriptions, re-embedding via
the configured `[LOCAL]`/`[REMOTE]` embedding endpoint. The utility SHALL
create table and indexes idempotently, upsert in batches keyed by a stable
document id, and SHALL run against PostgreSQL 15.

#### Scenario: Import existing vectors.bin
- **WHEN** the utility runs with --from-bin pointing at a store directory
- **THEN** all vectors and metadata are loaded into the database unchanged and no embedding endpoint is called

#### Scenario: Rebuild from resource descriptions
- **WHEN** the utility runs with --csv and a configured embedding endpoint
- **THEN** title+notes (+group) texts are embedded in bounded batches and upserted, matching agentIndex.py's text construction

#### Scenario: Idempotent re-run
- **WHEN** the same source is imported twice
- **THEN** rows are replaced by their stable document id with no duplicates

#### Scenario: PostgreSQL 15 compatibility
- **WHEN** the schema and index statements run on PostgreSQL 15
- **THEN** they succeed without using any newer-version features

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
