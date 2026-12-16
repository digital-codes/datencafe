# Design

## Context

`agent_docs` (created 2026-12-15, see archived
`2026-12-15-migrate-search-postgres-hybrid`) currently holds
`id, portal, package, title, notes, group_name, mimetype, url,
embedding vector(dim)` with an HNSW + two GIN trgm indexes; 500k govdata
rows were imported on top of 786 ka-tp rows. The DB was dumped by the owner
on 2026-12-16, so govdata can be dropped safely; the govdata harvest CSV
remains on disk as the deepest fallback. `tools/pgImport.php` is the single
ops CLI (PHP/pdo_pgsql, PG15-compatible DDL); `agentSearch.php` serves the
hybrid query. See proposal.md — Why.

## Goals / Non-Goals

**Goals:**
- Provenance + rights metadata in the index: normalized licenses
  (`licenses` table), crawl stamp, harvest `date`/`latest`, `location`,
  `geo` (jsonb) — all nullable except where the harvest provides values.
- Combined `notes_description` corpus text (notes + description) as the
  storage column and as the embedding input, with the ka-tp corpus rebuilt.
- An embedding-free ops mode to drop one portal's rows.
- Endpoint results carry the new metadata; client code stays untouched.

**Non-Goals:**
- Re-importing govdata; populating `geo` values; a `bw` blacklist entry or
  live-portal template entry; ranking/weight/embedding-model changes; UI
  changes beyond JSON passthrough.

## Decisions

### D1: Normalized `licenses` table (owner suggestion, adopted)
`licenses(id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, uri text
NOT NULL UNIQUE, label text NULL)` and
`agent_docs.license_id integer NULL REFERENCES licenses(id)`.
Normalizing wins over a flat text column: the corpus has ≈6 distinct uris
over 786 ka-tp rows (govdata dataset license density was even higher), the
UI/prompts want a human-readable label ("CC BY 4.0") alongside the uri, and
future license-scoped filtering is a cheap join. Costs: one join per import
batch and one per search row pool — negligible at teaching-tool scale.
- Import mapping: non-empty `license_id` → upsert by uri
  (`INSERT ... ON CONFLICT (uri) DO UPDATE SET uri = EXCLUDED.uri RETURNING
  id`), cached in a per-run PHP map; empty string → NULL reference (no
  empty-uri row). Label comes from a small static known-licenses map in
  `tools/pgImport.php` (dcat-ap.de cc-by/4.0, cc-by-nd/4.0, cc-by-nc/4.0,
  cc-zero, dl-de/by-2-0, dl-de/zero-2-0); unknown uris get a row with NULL
  label. Updates never overwrite an existing label.
- Alternative (flat `license text` column) — rejected: labels would live in
  every row and dedupe/attribution-handling would be string surgery.

### D2: Time columns are `timestamptz`
`crawled_at`, `date`, `latest` as absolute instants: the owner's crawl
datetimes are Europe/Berlin wall times ("2026-03-17 12:00", "2026-10-29
17:34" — parsed with an explicit `Europe/Berlin` DateTimeZone), the harvest
`date`/`latest` are epoch milliseconds (JSON; `created`-style ISO strings
verified UTC) or UTC datetime strings (CSV). Naive `timestamp` storage was
the alternative and is rejected — it silently depends on the server's
`TimeZone` setting and would mix Berlin wall times with UTC instants.
`--crawled` parses `Y-m-d H:i(:s)?`; unparseable values abort with a usage
error before any write. Non-numeric/absent harvest timestamps → NULL.
Output: PDO returns ISO-8601 strings with offset; the endpoint passes them
through.

### D3: `notes` → `notes_description` rename + combined corpus text
Merge rule (owner decision 2026-12-16): trim both; both non-empty and
different → `notes + "\n" + description`; else whichever is filled; identical
texts stored once. The embedding input becomes
`title\nnotes_description\ngroup` (cap stays 1500), so every existing row's
vector would be stale — hence the full ka-tp re-import ("redo karlsruhe",
786 docs) instead of metadata backfill; govdata is dropped anyway.
- DDL is guarded: the rename runs only when `information_schema.columns`
  shows `notes` (idempotent re-runs skip it); the fresh-table `CREATE TABLE`
  uses `notes_description` directly. The rename auto-updates the GIN trgm
  index expression (index name `agent_docs_notes_trgm` stays — cosmetic).
- The HTTP response key stays `notes` (client `DatasetCard`, prompts and the
  portal-search path all assume it); only the DB column name changes.
- `--from-bin` (legacy flat stores) writes NULLs into the new columns; the
  rename does not affect it.

### D4: Import options and upsert surface
`--json`/`--csv` gain `--crawled <ts>` and `--location <str>` (batch
defaults; row `location` key overrides, row `geo` key is validated
`json_decode` → stored `::jsonb`, on invalid JSON the value degrades to NULL
with a warning). The upsert becomes `ON CONFLICT (id) DO UPDATE SET ...`
over all columns including license/timestamps/location/geo, so re-running an
import refreshes metadata wholesale. `date`/`latest` mapping: JSON ints via
epoch-ms; CSV strings parsed as UTC; failure → NULL (never aborts the run).
The BW rows get license/location/geo NULL (their file carries none) — the
`license_id` empty values are the documented empty case.

### D5: `--delete-portal <id>` mode
Plain `DELETE FROM agent_docs WHERE portal = :id` in one transaction,
printing the deleted row count; dry-run prints the would-be count. No
embedding config, no extension checks, no schema step (the table must exist
— missing table is a normal PDO failure). Alternatives (TRUNCATE+reload for
govdata; per-row filtering in imports) — rejected: slower or riskier for
other portals.

### D6: Search response extension
The pool subquery stays untouched; the outer SELECT gains
`LEFT JOIN licenses ON licenses.id = agent_docs.license_id` and the new
columns. `license` = uri, `license_label` = label, both NULL-valued keys
always present; `geo` jsonb arrives as a PDO string and is `json_decode`d
before `json_encode` of the response (import validated it already);
`crawled_at`/`date`/`latest` pass through as returned strings. The trigram
expression switches to `notes_description`. HNSW pool, weights, blacklist
and failure modes unchanged.

## Risks / Trade-offs

- [Irreversible govdata deletion] → DB dumped 2026-12-16 (owner-confirmed);
  the govdata harvest CSV remains on disk, so a re-import (~2.8 h at
  govdata rates) is the documented recovery. Tasks include a pre-flight
  row-count check (portal counts before/after each step).
- [Stale ka-tp vectors during redo] → the re-import upserts the same stable
  ids; the window where old vectors coexist with new metadata is bounded by
  the ~1-2 min run; no external consumer reads the raw table.
- [Bulk delete + re-import bloats the table] → `VACUUM (ANALYZE)
  agent_docs` after the govdata drop recovers dead tuples and refreshes
  planner stats before the ANN-pool queries run.
- [OGD label drift] → `label` seeds from a static map; new license uris get
  NULL labels rather than wrong ones; revisit if a corpus needs more.
- [CSV timestamp parse variance] → strict parse (`Y-m-d
  H:i:s(.u)?` UTC) with NULL fallback keeps the run alive on odd rows; the
  two known harvests parse cleanly.

## Migration Plan

On the deployment DB (resolved via the existing basedir-first config; the
deployment `config.ini` lives at `/var/www/files/datencafe/config.ini`):

1. Pre-flight: dump confirmed (owner, 2026-12-16); count rows per portal.
2. `php tools/pgImport.php --delete-portal govdata` — 495,727 rows gone,
   786 ka-tp preserved.
3. Schema migration (same tool, later step): `licenses` table, guarded
   `notes`→`notes_description` rename, new columns — idempotent, PG15-safe.
4. ka-tp redo: `--json /mnt_ai/data/odd26/DatenPortale/tp/items1-normal-
   karlsruhe.json --portal ka-tp --crawled "2026-03-17 12:00" --location
   karlsruhe` (license ids of this file verified identical to the older
   ka-tp file on 2026-12-16).
5. BW import: `--json tmp/items1-bw.json --portal bw --crawled
   "2026-10-29 17:34"` (~9,982 docs; `--embed-chunk 512` like the govdata
   run → a few minutes).
6. `VACUUM (ANALYZE) agent_docs`; verify counts (786 + 9,982), metadata
   spot checks, and curl round trips through `agentSearch.php`.

Rollback: restore the 2026-12-16 dump (or re-import govdata from CSV if the
new corpus must coexist); the code paths are additive (old columns keep
their meaning except the rename, which is name-only).

### Third-party dependency changes (rule)
None — no dependency is added or removed; the utility remains PHP CLI on the
core `pdo_pgsql` extension.

## Open Questions

None.
