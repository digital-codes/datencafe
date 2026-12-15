# Design

## Context

`agentSearch.php` (phase 08) embeds the query server-side (BGE-M3 via
`[LOCAL]`/`[REMOTE]` `emburl`, chosen by `embedTier()`) and then routes to
either `pg` (PDO, `[SEARCH] dsn`) or `flat` (HTTP POST to
`tools/flatSearch.py`, `[SEARCH] flatUrl`). The index is built offline by
`tools/agentIndex.py` from harvest CSVs (`items1-*.csv` shape); the flat
store is `vectors.bin` + `meta.jsonl` + `dim.json`. Debug logging goes
through `debugLog()`. The remote machine now runs PostgreSQL 15 with
pgvector and pg_trgm extensions already created; local dev has 18/19, so
all SQL must stay within the PG15 feature set. See proposal.md — Why.

## Goals / Non-Goals

Goals:
- One hybrid SQL query inside the PHP layer (no separate service process).
- Per-signal relevance weights (`[SEARCH]`) and credentials (`[DB]`) in the
  deployment config.ini resolved via `accessLib.php`.
- Import tooling that can seed Postgres from the existing `vectors.bin`
  store or rebuild from harvest CSVs, PG15-safe and idempotent.
- Preserve the client-facing request/response surface (JWT gate, bounded
  results, card fields) so `src/services/agentTools.ts` stays untouched.

Non-Goals:
- Changing the embedding model/endpoint or the agent stage flow.
- CKAN keyword search and its proxy transport.
- Serving search results to unauthenticated users.

## Decisions

### D1: Single hybrid SQL query, vector weight + trigram weight
`agentSearch.php` runs one statement:

```sql
SELECT id, portal, package, title, notes, group_name, mimetype, url,
       ( :wv * (1 - (embedding <=> :vec::vector))
         + :wt * (SELECT COALESCE(max(greatest(word_similarity(w, title),
                                            word_similarity(w, notes))), 0)
                    FROM unnest(string_to_array(
                      regexp_replace(trim(:q), '[^[:alnum:]_]+', ' ', 'g'), ' ')) w)
       ) / (:wv + :wt)                                        AS similarity,
       1 - (embedding <=> :vec::vector)                       AS vector_score,
       (SELECT COALESCE(max(greatest(word_similarity(w, title),
                                     word_similarity(w, notes))), 0)
          FROM unnest(string_to_array(
            regexp_replace(trim(:q), '[^[:alnum:]_]+', ' ', 'g'), ' ')) w)
                                                              AS trigram_score
FROM agent_docs
WHERE portal = :portal                -- only when a portal is sent
ORDER BY similarity DESC
LIMIT :rows
-- column semantics per owner review (2026-12-15): the harvest's `url`
-- column holds a format/mimetype string, its `file` column the real link;
-- the table therefore stores mimetype/url and the response exposes
-- mimetype + url (no legacy `file` key).
```

Combined score is `wv*vectorSim + wt*trigramSim` normalized by `(wv+wt)`,
so the answer stays within 0..1 and each signal is individually weighted.
The response keeps `similarity` = combined score (client compatibility)
and adds `vector_score`/`trigram_score` for observability.

Trigram detail (owner-observed on the real 786-row tp corpus after the
first import): whole-string `similarity(title, :q)` rewarded generic query
words — "Schulen Karlsruhe" ranked "E-Scooter in Karlsruhe" above the
school datasets because "Karlsruhe" trigrams dominate. The shipped signal
is therefore the per-query-word MAX of `word_similarity` against title and
notes ("the best impression any query word makes"); placeholder revisit
from the alternative list below.

- Alternatives (D1 revision 2026-12-15, govdata scale): whole-string
  `similarity()` — WORSE in practice, see above; `word_similarity` on the
  whole query — still lets one generic word win; **ANN prefilter
  rerank — ACTIVATED for govdata (~496k rows): the trigram pass full-scan
  would run ~80 s, so the endpoint now reranks an HNSW pool of
  `max(200, 10*rows)` candidates in ~0.7-3 s** (trade-off: pure lexical
  matches with negligible cosine similarity are out of the pool);
  idf-style per-word weighting — deferred as over-engineering at
  teaching-tool scale.
- The combined `ORDER BY` cannot use the HNSW index (full scan). At
  teaching-tool scale (current corpus: 786 tp rows; govdata ~10^4) this is
  fine; the D1 prefilter alternative is the documented escape hatch.

### D2: Weight defaults and validation
`[SEARCH]` gains `vectorWeight` (default 1) and `trigramWeight` (default 1)
read with `INI_SCANNER_TYPED` as floats; negative weights or a zero sum
answer 500 with a config error. The `[SEARCH]` keys `backend`, `dsn`,
`flatUrl` are removed (breaking; see proposal).

### D3: Connection handling
Build `pgsql:host=...;port=...;dbname=...` from `[DB]` (`dbhost`/`dbport`
default 127.0.0.1/5432) and pass `dbuser`/`dbpass` as PDO constructor
arguments (never into the DSN string, never logged). Missing `[DB]` keys →
500 `DB configuration incomplete: <keys>`; missing `pdo_pgsql` driver →
500; connect/query failure → 502 with a descriptive (credential-free)
message. Debug logging keeps today's shape (user, query, result titles) —
no credentials or query vectors in logs.
### D4: Schema — reuse `agent_docs`
Same table layout already sketched in `agentIndex.py`'s SQL comments:
`agent_docs(id text PK, portal, package, title, notes, group_name,
mimetype, url, embedding vector(<dim>))` — the harvest's `url` column
(format/type string) lands in `mimetype`, its `file` column (real link)
in `url` (owner review 2026-12-15); cosine HNSW index
(`m=16, ef_construction=64`) and GIN trgm indexes on title/notes. Stable
id stays `<portal>:<package>:<rowidx>`; filenames/portal/windows keys are
kept in the row so re-imports upsert cleanly. pg_trgm `similarity()` top-N
is a scan anyway, so the GIN indexes mainly support optional `%`-prefilter
later — cheap insurance. HNSW needs pgvector >= 0.5: the import tool reads
`pg_extension.extversion` and falls back to no vector index (correctness
unaffected at this scale) instead of failing. Local tux3 runs pgvector
0.8.0 on PG18 (verified 2026-12-15); remote PG15 runs an unknown version —
the fallback covers it.

### D5: Import utility `tools/pgImport.php` (PHP CLI)
One CLI, two sources, one target — implemented in PHP (not Python) after
the operator confirmed that the search surface must work with the default
php/postgres/pdo stack on tux3 (PG18) AND the remote (PG15): every DB
access rides `pdo_pgsql`, which is installed on both hosts, so the utility
introduces zero new dependencies (no psycopg/pip on the remote, no
containers). Embedding for re-creation runs through PHP curl against the
same `[LOCAL]`/`[REMOTE]` `emburl`/`embmdl`/`embkey` settings with the
identical text construction as `agentIndex.py` (`title\nnotes\ngroup`,
`--text-max`).

- `--from-bin <store_dir>`: PHP reads `vectors.bin` (little-endian float32
  via `unpack('f*', ...)` on x86_64 hosts, shaped by `dim.json`) and
  `meta.jsonl` → direct batched upserts; no embedding calls, vectors
  stored unchanged.
- `--csv <harvest.csv>`: same rows_from_csv semantics as `agentIndex.py`
  (skip empty title+notes, `--limit`, `--text-max`), embeds in chunks of
  16 and normalizes each vector, then streams upserts.
- Config: `[DB]` from the deployment config.ini with the same basedir-first
  resolution as `accessLib.php` (basedir.txt → /var/www/files/datencafe,
  dev copy `public/php/config.ini` as local fallback), plus CLI overrides
  `--dbhost/--dbport/--dbname/--dbuser/--dbpass`; `--dry-run` prints
  counts/DDL only (no DB writes, no embedding calls); schema DDL (table,
  HNSW with `pg_extension.extversion` fallback to no vector index below
  0.5, GIN trgm indexes) runs first; chunked upserts (`ON CONFLICT (id)
  DO UPDATE` all columns, batches of 64) follow.

### D7: DB-first search routing (owner decision, 2026-12-15)
The client tool `search_datasets` (`src/services/agentTools.ts`) now
queries the indexed database BY DEFAULT (`where: "db"`); the live CKAN
portal keyword search runs only on the explicit `where: "portal"` — set
by the model when the user names a portal ("was gibt es im Portal von
…") — or as the graceful fallback when `agentSearch.php` fails. The old
opt-in `semantic: true` flag is replaced by `where`; prompts (de/en)
instruct the model accordingly, and the DB call no longer filters by the
default portal unless the model passes one explicitly. The endpoint
surface is unchanged (it never consumed the flag).

### D8: Portal word blacklist (owner decision, 2026-12-15)
Generic words that appear on (almost) every row of a portal must never
create lexical hits. `public/php/blacklist.json` (committed, no secrets)
holds `{portals: [{name, url, words}]}` with `name` = the portal id
stamped in `agent_docs` (and the datasets template id) and `url` = base
URL for documentation. `agentSearch.php` loads it per request: the query
word list for the trigram signal drops blacklisted words (case-insensitive
exact match after punctuation stripping); with no portal scope the union
of all lists applies; a missing/invalid file disables filtering instead of
failing. The vector embedding still uses the ORIGINAL query (semantic
layer stays complete — words are only blocked as lexical hits).

### D6: Runtime configuration file
One config: `accessConfigIniFile()` (basedir, e.g.
`/var/www/files/datencafe/config.ini`). `agentSearch.php` already reads
it; `[DB]` joins it there. `config.ini.example` is updated in parallel so
the documented keys and the deployed keys stay in lockstep.

## Risks / Trade-offs

- [Remote pgvector predates HNSW] → D4 version detection + graceful
  no-index fallback; local tux3 has pgvector 0.8.0, remote version read at
  rollout (first pgImport run prints the detected version).
- [PHP stack differences local (PG18) vs remote (PG15)] → all DDL and
  query SQL limited to PG15 features; local development/verification runs
  on the default PG18 service; no containers and no pip-only tools.
- [`pdo_pgsql` missing from a deployed PHP] → explicit 500 naming the
  driver; operator-confirmed present on tux3 and the remote (php -m).
- [Weight misconfiguration] → D2 validation with explicit 500; example
  values (0.7/0.8) documented in config.ini.example.
- [Credential leakage] → PDO args outside DSN, no logging of `[DB]`
  values; config.ini stays git-ignored (existing hygiene).

## Migration Order

1. Prerequisites verified on tux3 (2026-12-15): `php -m` includes
   `pdo_pgsql` + `pgsql` (PHP 8.4), local PG18 cluster with pgvector
   0.8.0 / pg_trgm 1.6; the remote runs PG15 + PHP 8.4 with `pdo_pgsql`
   per operator check — pgvector version there is read at first import.
2. Run `php tools/pgImport.php` (source: existing `vectors.bin` store if
   reachable, else `--csv` rebuild) — creates `agent_docs` + indexes,
   seeds the DB. On the remote this runs locally at the prompt (no SSH
   tunneling from tux3).
3. Deploy the PHP change (`agentSearch.php` hybrid/pg-only + weights) and
   the updated deployment `config.ini` (`[DB]` + `[SEARCH]` weights,
   legacy `[SEARCH]` keys removed).
4. Update `config.ini.example`, `docs/agent-assistant.md` and the phase
   notes: flat backend retired, `[DB]` keys, utility usage.
5. Stop the `flatSearch.py` service on the remote host (the store files
   stay for rollback) — operator action at rollout.

Rollback: revert the PHP deployment, restore the `[SEARCH]` flat keys and
restart `flatSearch.py` — the flat store files are untouched by this
change. The Postgres table can remain (no conflict).

### Third-party dependency changes (rule)
- Runtime dependency **removed**: the Python/numpy HTTP search service
  (`flatSearch.py`) leaves the runtime stack (kept in the repo as legacy
  ops tooling); the runtime config keys `backend`/`dsn`/`flatUrl` are
  removed with it.
- **No new dependencies**: the import utility is PHP CLI on `pdo_pgsql`
  (present on tux3 and the remote); no psycopg/pip and no containers —
  operator requirement: the whole flow must run on the default
  php/postgres/pdo of both hosts.
- The planned `psycopg[binary]` pin in `tools/requirements.txt` is
  dropped; `tools/requirements.txt` stays untouched.
- Removed config (not code deps): `[SEARCH] dsn`, `flatUrl`, `backend`.
- PHP: no new composer libraries; only the core `pdo_pgsql` extension.

## Open Questions

None.
