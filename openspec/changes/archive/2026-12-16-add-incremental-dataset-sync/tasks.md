# Tasks

## 1. Schema + identity foundation (tools/pgImport.php)

- [x] 1.1 `tools/pgImport.php` — add `name`/`rid`/`dataset_id` columns to the schema step (`ADD COLUMN IF NOT EXISTS`, PG15-compatible, part of applySchema), the fresh-table CREATE statement, and the row mapping (`name` from the resource name, `rid` from a future resource-uuid key, `dataset_id` from the harvest's `id` dataset uuid; flat stores → NULL); verify DDL runs twice idempotently on the local PG18 instance and `php tools/pgImport.php --help` documents nothing new yet.
- [x] 1.2 `tools/pgImport.php` — implement the identity helpers: `syncKey12(name, url)`, descriptive tie separation (short hash over description/notes_description + created + last_modified, no sequence numbers, per design D1), `rid`-based id override, and the content fingerprint (sha1 over title/notes_description/group/mimetype/url/license/date/latest/name); verify with a small PHP harness over fixture rows (identity stable under row insertion; ties in the govdata-style fixture separate on the descriptive bundle; unique across all three harvest files parsed via the mapping).
- [x] 1.3 `tools/pgImport.php` — switch the default `--csv`/`--json` upsert id from positional to the stable key; verify a fresh import of `tmp/items1-bw.json --portal bw` yields the expected ids and that a second full import replaces ids in place with no duplicates.

## 2. Incremental sync mode (tools/pgImport.php)

- [x] 2.1 `tools/pgImport.php` — implement `--sync` for `--csv`/`--json`: load the stored portal rows once, classify each harvested row (unchanged skip-metadata-refresh / changed in-place re-embed / new embed / gone report per design D2), `--prune` opt-in deletion, `--dry-run` classification counts + 20-row lists, report line; verify against the local PG18 with a mutated bw fixture (one description changed, one row added, one removed): expected counts print and unchanged rows make zero embedding calls.
- [x] 2.2 `tools/pgImport.php` — legacy re-key migration inside the sync path (positional ids → stable keys, embedding copied on fingerprint match; changed/gone rows follow classification per design D3); verify the full deployment corpus re-keys 10,768 rows with zero embedding calls and identical per-portal counts.
- [x] 2.3 `tools/pgImport.php` — update usage/`--help` and the header comment for `--sync`/`--prune` and the new id scheme; verify the output renders and `--sync --dry-run` performs no writes.

## 3. Verification + docs (same session as implementation)

- [x] 3.1 End-to-end sync on the deployment DB: run `--sync` over fresh copies of both ka-tp and bw harvests (crawled stamps refreshed), then a second run (all unchanged, no embedding calls); verify per-portal counts, a spot query via `public/php/agentSearch.php` (ids in the new format, `dataset_id` non-null on ka-tp/bw hits, all metadata keys present), and `npx vitest run tests/agentTools.test.ts tests/agentDegradation.test.ts` + `npm run typecheck` stay green.
- [x] 3.2 `docs/agent-assistant.md` — document the stable id scheme, the `--sync`/`--prune` usage (fresh harvest -> sync -> prune flow), the changed/new/gone report and the `dataset_id` response key (live `package_show?id=...` update-check recipe for the agent); `docs/phase-08-notes.md` — hand-over note for the owner's harvest scripts (export the CKAN resource uuid as `rid`; the dataset uuid already rides every row's `id`); verify the documented commands parse as written against the tool and the docs carry no stale positional-id claim.

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied (documentation consistency crosscheck included).
- Verify the archived result.
