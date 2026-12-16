# Tasks

## 1. Schema migration in tools/pgImport.php

- [x] 1.1 `tools/pgImport.php` — guard + extend the schema step: guarded `ALTER TABLE agent_docs RENAME COLUMN notes TO notes_description` (only when `information_schema.columns` has `notes`), new columns `license_id int REFERENCES licenses(id)`, `crawled_at timestamptz`, `date timestamptz`, `latest timestamptz`, `location text`, `geo jsonb` (all nullable, `ADD COLUMN IF NOT EXISTS`), `licenses` table per design D1 (identity id, unique uri, nullable label) and the fresh-table `CREATE TABLE` rewritten with `notes_description`; verify by running the DDL against the local PG18 twice (idempotent) with data present (rename keeps text, second run no-ops).
- [x] 1.2 `tools/pgImport.php` — add the static known-license label map (dcat-ap.de cc-by/4.0, cc-by-nd/4.0, cc-by-nc/4.0, cc-zero, dl-de/by-2-0, dl-de/zero-2-0 per design D1) and a `licenses` upsert helper (`ON CONFLICT (uri) ... RETURNING id`, per-run cache); verify via a small PHP harness against the local PG18 that repeated lookups return one row and unknown uris get NULL labels.

## 2. Import mapping and options in tools/pgImport.php

- [x] 2.1 `tools/pgImport.php` — row mapping: merge `notes`+`description` into `notes_description` per design D3 (both+diff → joined, equal → once), map `date`/`latest` (JSON epoch ms, CSV UTC datetime strings, non-numeric → NULL), `license_id` → license reference, per-row `location`/`geo` (geo `json_decode`-validated, invalid → NULL with warning); extend `flatRow`/`jsonRows`/`csvRows` and the upsert column list; verify with `--limit 50 --dry-run` counts on `tmp/items1-bw.json` (9,982 rows would embed) and a PG18 test row asserting the stored combination + timestamps.
- [x] 2.2 `tools/pgImport.php` — add `--crawled <ts>` / `--location <str>` options (Y-m-d H:i(:s)? parsing with explicit Europe/Berlin zone per design D2; unparseable `--crawled` aborts before writes; absent → NULL) and stamp them into every upserted row; verify `--crawled "2026-03-17 12:00"` lands as `2026-03-17T12:00:00+01:00` in the local PG18 and a bogus value exits non-zero without writes.
- [x] 2.3 `tools/pgImport.php` — add the `--delete-portal <id>` mode (one transaction `DELETE ... WHERE portal = :id`, prints deleted count, `--dry-run` prints the count only, no schema/extension/embedding steps per design D5); verify on the local PG18 with test rows in two portals (one portal's rows gone, other intact, count printed).
- [x] 2.4 `tools/pgImport.php` — update `--help`/usage text (new options + modes) and the header comment block; verify `php tools/pgImport.php --help` renders them and `--dry-run` on each mode prints no writes.

## 3. Search endpoint metadata (public/php/agentSearch.php)

- [x] 3.1 `public/php/agentSearch.php` — outer SELECT gains `LEFT JOIN licenses` + `license`/`license_label` + `location`, `geo` (jsonb `json_decode`d), `crawled_at`/`date`/`latest` passthrough, and the two trigram expressions switch to `notes_description`; null keys always present per design D6; verify with a curl round trip against a locally seeded PG18 corpus (a row with and one without metadata).
- [x] 3.2 Confirm no client changes are needed in `src/services/agentTools.ts` / `src/services/agent.ts` (rows spread verbatim; `DatasetCard.license` exists) and run `npx vitest run tests/agentTools.test.ts tests/agentDegradation.test.ts` plus `npm run typecheck`.

## 4. Documentation (same session as implementation)

- [x] 4.1 `docs/agent-assistant.md` — document the schema additions (licenses normalization, provenance columns, `notes_description` combined text), the new `--crawled`/`--location`/`--delete-portal` surface, and the response's new fields; verify the documented commands parse as written against the tool.
- [x] 4.2 `docs/phase-08-notes.md` (and `README.md` if it counts portals/corpus) — record the govdata drop, the ka-tp rebuild, the bw corpus (9,982 docs) and the metadata extension; verify docs' statements match `tools/pgImport.php` + `public/php/agentSearch.php` (docs ↔ code sync rule).

## 5. Data migration on the deployment DB (operator flow)

- [x] 5.1 Pre-flight on the target DB (`[DB]` of `/var/www/files/datencafe/config.ini`, resolved by the tool's basedir-first logic; use `--agent-config` explicitly): record per-portal row counts (expect 495,727 govdata + 786 ka-tp) and confirm the 2026-12-16 dump exists (owner statement); verify the counts print before anything changes.
- [x] 5.2 Run `php tools/pgImport.php --delete-portal govdata` against the deployment DB; verify deleted count = pre-flight govdata count, ka-tp rows intact (re-count).
- [x] 5.3 Run the ka-tp redo: `php tools/pgImport.php --json /mnt_ai/data/odd26/DatenPortale/tp/items1-normal-karlsruhe.json --portal ka-tp --crawled "2026-03-17 12:00" --location karlsruhe --tier local`; verify 786 docs re-embedded/upserted, stable ids unchanged, license references populated (only 8 empty), `crawled_at` 2026-03-17T12:00+01:00, `location` karlsruhe.
- [x] 5.4 Run the BW import: `php tools/pgImport.php --json tmp/items1-bw.json --portal bw --crawled "2026-10-29 17:34" --tier local` (`--embed-chunk 512` if throughput demands); verify ~9,982 docs upserted with 0 missing urls, NULL license/location/geo, `crawled_at` 2026-10-29T17:34+01:00, and NO govdata rows anywhere.
- [x] 5.5 `VACUUM (ANALYZE) agent_docs` on the deployment DB (psql via the same credentials if a client is available; else the tool's next run confirms table health); final counts = 786 + ~9,982, and end-to-end curl of `agentSearch.php` (scoped `ka-tp`, scoped `bw`, unscoped) showing metadata fields incl. license on ka-tp hits — verify per spec scenarios.

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied (documentation consistency crosscheck included).
- Verify the archived result.
