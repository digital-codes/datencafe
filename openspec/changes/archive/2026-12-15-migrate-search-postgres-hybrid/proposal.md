# Proposal

## Why

The semantic dataset search runs on a separate Python/numpy service
(`tools/flatSearch.py`) over a flat binary store: cosine ranking is the
only signal, there is no lexical/typo-tolerant matching, and an extra
process must be kept alive per deployment. A Postgres 15 server is now
available on the remote machine (pgvector and pg_trgm extensions already
created), so search can live entirely inside the existing PHP layer: one
hybrid query ranks by embedding similarity AND trigram similarity, with
per-signal relevance weights configurable per deployment.

## What Changes

- Postgres becomes the only semantic-search backend for `agentSearch.php`
  (PDO/pdo_pgsql): hybrid ranking that combines
  - vector similarity `1 - (embedding <=> :q)` (pgvector, HNSW index), and
  - trigram similarity via pg_trgm over title/notes,
  - weighted by individually configurable relevance weights in `config.ini`
    (e.g. `trigramWeight = 0.8`, `vectorWeight = 0.7`); normalized to a
    0..1 overall score, with both component scores returned per hit.
- **BREAKING**: the `[SEARCH] backend = flat` path and the flat
  `flatUrl` routing are removed from `agentSearch.php`. When the database
  is unreachable/`[DB]` is unconfigured, the endpoint fails with a clear
  HTTP 502/500 error (the existing client-side keyword fallback in
  `src/services/agentTools.ts` still applies). `tools/flatSearch.py` stays
  in the repository as legacy ops tooling but is never called by runtime code.
- Database credentials move to a new `[DB]` section of the deployment
  `config.ini` (`/var/www/files/datencafe/config.ini`, resolved through
  `accessLib.php`): `dbname`, `dbuser`, `dbpass` (+ optional `dbhost`/
  `dbport`, default 127.0.0.1:5432). The old `[SEARCH] dsn` is replaced.
- New import utility `tools/pgImport.py` with two sources:
  - `--from-bin <store>`: import the existing flat store
    (`vectors.bin` + `meta.jsonl` + `dim.json`) into Postgres without
    re-embedding, and
  - `--csv <harvest.csv>`: recreate the initial vector set from the
    resource descriptions (re-embeds via the configured `[LOCAL]`/
    `[REMOTE]` embedding endpoint, reusing `agentIndex.py` helpers).
  It creates the schema (`agent_docs` table, HNSW + trigram GIN indexes)
  idempotently and upserts in batches. Target compatibility: PostgreSQL 15
  (the local dev 18/19 must not exceed PG15 SQL/features).

## Capabilities

### New Capabilities
- `dataset-search`: the server-side semantic dataset-search backend —
  hybrid pgvector + pg_trgm search over the harvested corpus, its
  configuration surface (`[DB]`, `[SEARCH]` weights) and error behavior,
  plus the index-import tooling contract.

### Modified Capabilities

## Impact

- `public/php/agentSearch.php` — new DB-backed hybrid query, `[DB]`
  connect handling, removal of the flat/HTTP routing.
- `public/php/config.ini.example` — `[DB]` section added, `[SEARCH]`
  rewritten (weights, no backend/dsn/flatUrl); deployment
  `/var/www/files/datencafe/config.ini` gains the same keys.
- `tools/pgImport.py` (new), `tools/agentIndex.py` (reused as embedding/CSV
  source; docs updated), `tools/flatSearch.py` (retired from runtime).
- Remote Postgres 15: table `agent_docs` + pgvector/pg_trgm indexes
  (extensions already created); new dev dependency `psycopg` pinned in
  `tools/requirements.txt` for the import utility.
- Client `src/services/agentTools.ts` unchanged — same
  `agentSearch.php` request/response surface, existing keyword fallback.

## Out of Scope

- CKAN keyword search (`package_search`/`package_show`) — unchanged.
- `agentChat.php`, model tiering, and the assistant stage flow.
- Embedding model/endpoint choice — stays BGE-M3 family via the
  `[LOCAL]`/`[REMOTE]` `emburl` settings; nothing re-embeds lazily.
- UI changes to search result rendering (cards stay as they are).
- pgvector index tuning beyond sane defaults; deployments older than
  PostgreSQL 15; admin/backup policies for the new database.
- Removing `tools/flatSearch.py` from the repository (retired from
  runtime only).
