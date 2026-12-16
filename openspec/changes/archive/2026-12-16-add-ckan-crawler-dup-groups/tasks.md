# Tasks

## 1. Corpus library extraction (tools/pgCorpusLib.php)

- [x] 1.1 Extract the shared corpus internals from `tools/pgImport.php` into `tools/pgCorpusLib.php` (mapping: normalizeRow/fileExtMime/combinedNotes/tsFromHarvest/geoLiteral/flatRow; identity: syncKey12/tieBundleHash/fingerprint/normTs/tieGroupCounts/plainDocId/stampBatchMeta; DB: LICENSE_LABELS/licenseUpsert/applySchema/upsertBatch/embedChunk/normalize/vecLit) and require it from `tools/pgImport.php`; verify `php -l` on both, `php tools/pgImport.php --help` still renders, and `tools/pgImport.php --sync` on ka-tp re-runs unchanged=786 with zero embedding calls on the local PG18.
- [x] 1.2 Add the duplicate-group schema to `tools/pgCorpusLib.php` applySchema (`dup_groups` table + `datasets.dup_group_id` FK per design D4) plus a `regroupDuplicates($pdo)` helper that recomputes membership idempotently; verify on the local PG18: two portals with same (name,url) rows land in one group, a third portal joins it, pruning a member leaves the group accurate.

## 2. Crawler (tools/ckanCrawl.php)

- [x] 2.1 Create `tools/ckanCrawl.php` (PHP CLI, curl + pdo_pgsql): `[CRAWL]` portals/skipPackages config resolution like `pgImport` (deployment config.ini + `--url`/`--agent-config` overrides), paged `package_search` retrieval with retry/rows fallback (design D2), dataset→row mapping through the corpus lib (ka-tp skip list honored, member-city location mapping from CKAN organizations per design D3), classification via the shared sync code path, `--dry-run` counts, crawl-stamp refresh, report line `crawled portal X: refresh=A changed=B new=C pages=P requests=R`; verify the request count on readi is pages-bounded (not per-dataset) and the ka-tp skip fires by pointing the crawler at the karlsruhe portal with `--limit` small.
- [x] 2.2 Wire `regroupDuplicates($pdo)` into the crawler and import-tool flushes (post-sync/crawl single SQL step, design D4); verify on the local PG18 that a crawl inserting a bw+readi shape of the same resource identity yields one dup_groups row with two members and that re-running is a no-op.
- [x] 2.3 Karlsruhe geofix probe in `tools/ckanCrawl.php` + `tools/pgCorpusLib.php` (wfsJsonMimeProbe, owner amendment 2026-12-16): every WFS-export row (service=WFS + outputFormat=) is probed with the one-feature json variant; FeatureCollection → mimetype geojson, raw JSON → json, and the stored URL REWRITTEN to the json variant (failing probes untouched); verify all ka-tp tran-group candidates: probe report line, stored urls carry outputFormat=json, mimetype distribution geojson/json, and the one-time identity churn settles (old csv-url ids pruned with --prune).

## 3. Search response (public/php/agentSearch.php)

- [x] 3.1 `public/php/agentSearch.php` — add `dup_count` to the outer SELECT (correlated subquery over `dup_group_id`, design D5) and the null-safe response mapping; verify via a curl round trip on the locally seeded corpus: a reproduced copy-of-two-resources case shows `dup_count: 1` for group members and `null` for unlinked rows, and `tests/agentTools.test.ts`+`agentDegradation.test.ts` + `npm run typecheck` stay green.

## 4. Crawl runs + docs (same session as implementation)

- [x] 4.1 Crawl runs on the deployment DB in this order: readi `--dry-run` then real (portal `readi`), then ka-tp, then bw; verify corpus counts (readi ≈ its live dataset count, ka-tp/bw row counts preserved), the crawl report lines, `dup_groups` populated for the trk/mobidata overlaps, readi location distribution (ettlingen/rastatt/bruchsal > 0, uebergreifend NULL), and a `package_show?id=<dataset_id>` spot check on a surfaced readi dataset.
- [x] 4.2 `config.ini.example` gains the `[CRAWL]` section (no real credentials — just portal urls + skip list) and `docs/agent-assistant.md` documents the crawler (usage, dup_count semantics, the "no downloads" statement) plus the python-scripts hand-over in `docs/phase-08-notes.md`; verify the documented commands parse as written and the docs carry no stale claims about harvest-file-driven corpus fills.

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied (documentation consistency crosscheck included).
- Verify the archived result.
