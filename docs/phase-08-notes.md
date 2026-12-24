# Phase 08 — agent assistant (notes and hand-over)

Split-08 change `split-08-agent-assistant` applied on the datencafe fork
(2026-12-11). Implements the interactive, graph-aware chat assistant with
CKAN dataset discovery (keyword + semantic vector search), a staged build
flow and journal-backed undo.

## Owner decisions recorded

- **CKAN transport (2026-12-11)**: not all CKAN portals enable CORS —
  discovery rides the phase-05 stack (direct → `corsProxy`; portal hosts
  go into the `access.ini [PROXY]` allow-list — originally the `config.php`
  template, moved with the config.php removal, see access.ini.example).
- **Vector search (2026-12-11, owner-verified options)**: server-side
  semantic search behind the one `search_datasets` tool — embeddings by
  **BGE-M3** (Ollama `bge-m3` or hosted IONOS `/v1/embeddings`), backend
  **pgvector** (Postgres+HNSW) or **numpy brute-force** (`flat`,
  tools/flatSearch.py, ka-tp ≈3.4k rows verified; govdata ≈550 MB builds
  chunked). No new browser/npm dependencies.
- **Search backend migration (2026-12-15)**: `flat` retired in favour of
  PostgreSQL hybrid search (pgvector + pg_trgm, per-signal weights) fully
  inside the PHP layer — OpenSpec change `migrate-search-postgres-hybrid`.
  Stack verified for tux3 + remote (no SSH in between, scripts must run on
  the default stack of both hosts): PHP 8.4 with `pdo_pgsql`+`pgsql`
  (`php -m`, both hosts), page-local dev instance PG18.6 with
  `vector 0.8.0` / `pg_trgm 1.6`, remote PostgreSQL 15 (pgvector version
  read at first `tools/pgImport.php` run; HNSW skipped below pgvector
  0.5). Import utility: `tools/pgImport.php` (PHP CLI, PDO only — no
  psycopg, no docker, no pip).
- **Corpus reset + search metadata (2026-12-16, OpenSpec change
  `add-license-and-crawl-metadata`)**: after the govdata import (~500k rows)
  proved too large for the teaching tool (DB dumped by the owner 2026-12-16
  first), the corpus was reset and enriched. `datasets` gained a
  normalized `licenses` table (unique harvest `license_id` uris,
  human-readable labels, NULL for unknown/empty), provenance columns
  `crawled_at` (per-batch portal-crawl wall time, `--crawled`,
  Europe/Berlin), `date`/`latest` (harvest instants from epoch-ms/UTC ISO),
  `location` (batch/`--location`, ka-tp = "karlsruhe") and `geo` (jsonb,
  filled by future geofixed harvests), plus the column rename
  `notes` → `notes_description` holding notes + description combined
  (embeddings rebuilt over the combined text — ka-tp re-imported, 786 docs).
  New import modes: `--crawled`, `--location`, `--delete-portal`.
  Final corpus: 786 ka-tp (crawl 2026-03-17 12:00, licensed 778/786) +
  9,982 bw (`tmp/items1-bw.json`, portal `bw`, crawl 2026-10-29 17:34,
  license/location/geo NULL); govdata NOT re-imported (rows deleted,
  `VACUUM (FULL, ANALYZE)` reclaimed 4,833 MB → 114 MB;
  `--delete-portal govdata` is the re-runnable recipe). `agentSearch.php`
  returns `license`/`license_label`/`location`/`geo`/`crawled_at`/`date`/
  `latest` per result (keys always present, null when unset; trigram signal
  reads `notes_description`); client code passes rows through unchanged.
  Same-day mimetype bugfix (owner report): `fileExtMime` let host dots leak
  URL tails into `mimetype` (2,136 rows, e.g. `de/graphiql`); fixed to the
  last path segment + alphanumeric cap, rows repaired in place (no re-embed).
- **Stable ids + incremental sync (2026-12-16, OpenSpec change
  `add-incremental-dataset-sync`)**: document ids are content-derived
  (`<portal>:<package>:<key12>` from resource name+url; ties via the
  notes/created bundle; `<portal>:<rid>` once harvests export the CKAN
  resource uuid) and `datasets` gained `name`/`rid`/`dataset_id`
  (the dataset uuid rides the search response for by-id `package_show`
  update checks). `--sync` classifies a fresh harvest against the corpus —
  unchanged rows skip the embedding endpoint (metadata refresh only),
  changed/new re-embed, gone rows report (deleted only via `--prune`); the
  first run re-keys a positional-id corpus with copied embeddings (ka-tp
  done 2026-12-16: 786 rows, 0.6 s, zero embedding calls). The bw corpus
  rows remain positional until its next harvest syncs (its `items1-bw.json`
  was removed by the owner; the fresh harvest should come from the new
  `tmp/getCkanBw.py` — hand-over: export the CKAN resource uuid as `rid`
  there so ids bypass the tie logic).
- **Live CKAN crawler + duplicate links (2026-12-16, OpenSpec change
  `add-ckan-crawler-dup-groups`)**: `tools/pgCorpusLib.php` now carries the
  shared corpus machinery (mapping/identity/sync engine) used verbatim by
  BOTH `tools/pgImport.php` (offline harvest files) and the new
  `tools/ckanCrawl.php` (live CKAN portals via paged `package_search`, no
  downloads, one request per ~1,000 datasets). readi (the Technologieregion
  collective portal, 201 datasets / 540 resources member cities
  Baden-Baden/Bretten/Bruchsal/Ettlingen/Rastatt/Rheinstetten/Stutensee)
  crawled with location mapped per member city; ka-tp live diff re-embedded
  764 rows (the live portal has drifted far from the March normalized
  harvest) with 24 new/22 gone kept un-pruned. Duplicates are LINKED, never
  skipped: `dup_groups` + `datasets.dup_group_id` (group key
  sha1(name|url), >2 copies supported, recomputed idempotently); search
  results expose `dup_count`. Portal hand-OVER: daten-bw.de stopped
  answering the CKAN API at the root path (Next.js front, 404/403) — bw
  stays on the owner's harvest until the API location changes (hunt closed
  2026-12-16: production + www-test both 404 on every CKAN/DCAT path, SPA
  search routes WAF-block non-browser clients, the test-front FAQ promises
  a login-free CKAN API — mid-migration; crawler + `portals[bw]` are ready
  for when it returns); ka-tp readi URLs and the dataset uuid
  (`dataset_id`, enables by-id `package_show` update checks) verified live.
  Schema: +`dup_groups`, `datasets.dup_group_id`; no new dependencies
  (curl + pdo_pgsql).

### Rollout handover for the remote host (PG15, operator actions)

Every step below was rehearsed successfully on tux3 (2026-12-15) —
including the curl round trip with weight checks; only the remote-host
execution remains. Prerequisite handled locally as well: the search
database user needs password-based authentication in `pg_hba.conf` for
`127.0.0.1` (Ident auth refuses `[DB]` logins — scrypt scram entry added
for `datencafe` on tux3; expect the same on the remote). From the repo on
the remote:

## Config resolution for the corpus CLIs (pgImport / ckanCrawl / agentIndex.py / pgMimetypesFromUrl)

The deployment `config.ini` is ALWAYS defined via `basedir.txt` (owner
decision 2026-12-22 — there is no separate config.ini lookup): the file
`basedir.txt` holds ONE line pointing at the access-files directory, and
`config.ini` lives there next to `access.ini`/`users.csv`. The corpus
CLIs share `tools/pgCorpusLib.php resolveConfigIni()`; the CLI flag is
`--basedir-txt <path>` = the PATH to a basedir.txt. Resolution order:

1. explicit `--basedir-txt <path>` — one-off runs against another
   instance/machine;
2. `php/basedir.txt` — the SERVER layout: the deployed bundle
   (`dist/php` staged, deployed as `<root>/php`, sibling of `tools/`);
3. `public/php/basedir.txt` — the repo/sandbox emulation (the basedir
   `config.ini` also carries `[DB]`; the crawler additionally reads
   `[CRAWL]` + `[tier]` sections from the same file).

With no resolvable basedir.txt the CLIs fail with
`no basedir.txt resolved (it names the DIRECTORY that holds
config.ini): pass --basedir-txt <path>` — then pass the deployment's
`basedir.txt` path. There is intentionally NO fallback to a bare
`config.ini` path or to `config.ini.example` (template only).

1. Prerequisites (operator-verified there): `php -m` shows `pdo_pgsql`
   + `pgsql`; the `dcaf`/PG15 database has `vector` + `pg_trgm` created;
   pgvector version prints on the first import run (HNSW auto-skip below
   0.5).
2. `config.ini` (`/var/www/files/datencafe`): keep `[DB] dbname/dbuser/
   dbpass` as set; DELETE the `dbhost`/`dbport` lines (they hold tux3's
   dev values — the remote answers on the default `127.0.0.1:5432`); keep
   `[SEARCH]` `vectorWeight`/`trigramWeight` (defaults 1 if absent).
3. Seed the index: `php tools/pgImport.php --from-bin
   /var/lib/datencafe/agent` (uses the store's flat vectors unchanged) or
   rebuild fresh from a harvest CSV with `--csv ... --portal <id>`.
4. Deploy the reworked `public/php/agentSearch.php` +
   `public/php/config.ini.example` (git pull into the deployment; on
   the server the bundle deploys as `php/`, see the config-resolution
   section above).
5. Stop the python service: kill the running `tools/flatSearch.py`
   process (e.g. `pkill -f flatSearch.py`) and remove it from any
   start-up script; the flat store files stay untouched for rollback.
6. Verify (valid JWT in `$TOKEN`, served web root `.../php/`):
   `curl -X POST http://127.0.0.1/php/agentSearch.php -H "Authorization:
   Bearer $TOKEN" -d '{"query":"...","rows":3}' -H 'Content-Type:
   application/json'` → expect `"backend":"pg"` with `vector_score` +
   `trigram_score` per result; `\di datasets*` in psql shows the HNSW
   + trigram indexes. Down/failure states: DB down → HTTP 502, `[DB]`
   incomplete → HTTP 500 (client keyword fallback takes over).
- **Local model testing (2026-12-11)**: Ollama `nemotron-3-nano:4b` as the
  dev/test LLM (slow CPU: first call ≈97 s model load, warm ≈14 s —
  `[LOCAL] timeout` must cover the load), production reference Mistral
  Small 3 (MoE).

## What landed (fork, uncommitted at session end)

- `public/php/agentChat.php` + `locking.php` + `config.ini.example`
  (commit-and-fill; runtime `config.ini` git-ignored): stateless relay
  adapted from rag_demo — datencafe JWT + role claims, `messages` array
  (client-side history/follow-ups), optional `tools` passthrough, tier
  routing any→LOCAL (file lock), user→REMOTE with named per-model entries,
  provider body quirks, hard caps (msg/chars/tools), 413/400/502 surfaces.
  Smoke: 11/11 matrix + real Ollama round trip.
- `public/php/agentSearch.php`: JWT-gated semantic search (embed query →
  pgvector or flat backend); `[EMBED]`/`[SEARCH]` config; keyword fallback
  client-side on embed failure. Verified end-to-end against real Ollama
  BGE-M3 + flat service on a ka-tp head sample.
- `tools/agentIndex.py`, `tools/flatSearch.py`: offline index (chunked
  harvest → BGE-M3 → vectors.bin+meta.jsonl+dim.json / pgvector upsert
  SQL) and the stdlib+numpy cosine top-k service
  (digital-codes/ragExample/search shape, no flask/joblib).
- `src/services/{journal,designOps,agentTools,agentPrompts,agent}.ts`:
  append-only actor-labelled journal with reverse-order undo and captured
  inverses (offline re-add incl. PubStore snapshot; import = one snapshot
  entry; positions/`clearFlow` excluded); validated write seam registered
  by WorkFlow; 10 MCP-shaped tools (gated writes); prompts deep-merge
  loader (`src/assets/agent/prompts.{de,en}.json` — **all** prompt text,
  per spec); chat store with native tool-calling loop + strict-JSON
  fallback (one repair round), plan-approval write gate, step/token caps,
  history trim.
- `WorkFlow.vue` chokepoints journaled: toolbar add (`createFlowNode`
  extraction), ctx-menu removal (full snapshot), drag-edge connect
  (`wireEdge` extraction, actor-aware), edge removal, popover configure
  (prior options captured), loadFlow import snapshot; executor registered
  for undo (`reAddNode`, configure/materialise, wire, clear+re-import).
- `src/components/agent/AgentPane.vue` slot into `src/views/WorkPage.vue`:
  bottom drawer, typed cards + plan approval, trace chips with actor
  badges, undo button, model/tier badge, mode chip (`UserStore.expert`),
  fullscreen on mobile, no-server state; i18n keys `titles.agent.*` added.

## Verification

- `npm run typecheck` — clean. `npm test` — 19 files / 147 tests green,
  incl. journal (6), agentTools (7), agentPrompts (5), degradation (2).
- Proxy matrix 11/11 (tiers, model routing/refusals, 413 caps, tool_calls
  round trip) + real LLM/embedding round trips documented above.
- Bundle: WorkFlow 1472.1 kB (+3.3 kB vs phase 07), AgentPane lazy chunk
  24.0 kB (9.3 kB gzip); whole agent loop is tree-split from the canvas.
- Known intermittent: 1 timing-flaky test appearing only occasionally
  under full parallel suite runs (event-order tests; green on immediate
  rerun, stable in isolation) — pre-dates phase 08 services, worth a
  dedicated look before phase 09.

## Hand-over for phase 09 / later

- Tool manifests are MCP-shaped (`{name, description, inputSchema}`);
  lifting any tool to an MCP server changes only its backend.
- Vector index: rebuild after portal harvest updates
  (`tools/agentIndex.py --csv ... --portal ...`); for govdata run with
  `--backend pg` and stream the SQL; the flat service binds 127.0.0.1.
- The journal is session-scoped; `clearFlow` resets it. If callers add new
  mutation paths, They MUST record at the chokepoint or route through the
  existing functions (actor parameter decides agent/user entry labels).
- History is client-side only (reload clears); if persistence is wanted,
  add a journal/messages serialisation to the design document — protocol
  change requires spec work (out of phase 08 scope).

## Installation provenance (git-package-sources change, 2026-12-12)

Resolution table — package → tag → locked commit (all GitHub, semver
ranged over tags; lockfile pins the same commits):

| package | version | tag | locked commit |
|---|---|---|---|
| dflib | 0.2.0 | v0.2.0 | ddb49400423cfc938925ee7e1e0d2ce |
| datapipes | 0.2.1 | v0.2.1 | 2ba6336ad4ccc176507f087a46d |
| dfconverters | 0.2.3 | v0.2.3 | 97dd08ed33352bd37cbfbaa67b4d5 |
| xlsxreader | 0.1.1 | v0.1.1 (originally v0.1.0, 8fae2a4fbdb4a26a45bfaf5201ca) | 3ef367337f0506c6c9a65411f56daf1d1f9a9ac3 |

The xlsxreader bump to v0.1.1 (fix-xlsxreader-sheet-mapping, 2026-12-16) fixes
worksheet-part resolution via workbook relationships (`r:id` -> `Target`);
previously the part name was derived from `sheetId`, which broke or silently
misread files where sheet ids and part ordinals disagree.

- npm 12 policy notes: project `.npmrc` carries `allow-git=root`; the
  git dependencies' `prepare` builds are approved in `package.json`
  `allowScripts` (pinned to repo commits — approve-scripts format). The
  user-level `allow-scripts` entry POISONS npm's child git-clone
  preparation installs (EALLOWSCRIPTS loop) — it had to go.
- dfconverters fix upstream: devDependencies' `dflib: file:../dfLib`
  broke git-clone installs (no sibling in the temp dir) — devDep now
  resolves from the dflib tag; tag v0.2.3 re-pointed (no library code
  change). Composer.lock digest at switch: 1d3795059b3cc291.
- Web bundle: `npm run bundle` (build + fresh zip, php vendor excluded);
  php smoke needs `composer install` in public/php first (mbstring
  platform quirk on this machine: `--ignore-platform-req=ext-mbstring`)
  — verified: fresh vendor + login round trip on the harness.
