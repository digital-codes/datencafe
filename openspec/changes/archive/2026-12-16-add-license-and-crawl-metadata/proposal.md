# Proposal

## Why

The `agent_docs` search index stores only ranking-relevant text and no
provenance metadata, so DB search results cannot tell the agent which license
a dataset carries (the live-portal path already returns `license_id`; the DB
path cannot), when it was last modified, or when/where a harvest was crawled.
The harvest JSON also carries a rich `description` (resource context like
"Download als GML") that is discarded today, and both `notes` and
`description` should feed the embedding text. At the same time the govdata
corpus (495,727 docs) proved too large for the teaching tool — the database
was dumped 2026-12-16 — and the corpus should shrink to the ka-tp rows plus
a new, regionally focused Baden-Württemberg harvest
(`tmp/items1-bw.json`, 9,982 docs, portal id `bw`).

## What Changes

- Schema extension (idempotent, PG15-compatible DDL via `tools/pgImport.php`):
  - new `licenses` table: `id` (identity PK), `uri` (unique, the harvest's
    `license_id` string), `label` (nullable human-readable name, seeded for
    known dcat-ap.de / dl-de licenses);
  - new `agent_docs` columns: `license_id int NULL REFERENCES licenses(id)`
    (empty harvest licenses map to NULL), `crawled_at timestamptz NULL`
    (datetime of the portal crawl, set per import batch, given as
    Europe/Berlin wall time), `date timestamptz`, `latest timestamptz`
    (harvest's epoch-millis / UTC ISO instants), `location text NULL`,
    `geo jsonb NULL`;
  - column rename `notes` → `notes_description` (per owner decision 2026-12-16).
- Combined corpus text ("notes_description"): harvest `notes` and
  `description` merge into one column — both non-empty and different →
  `notes + "\n" + description`, otherwise whichever is filled. The embedding
  text stays `title\nnotes_description\ngroup` (1500-char cap), so the
  corpus must be re-embedded: ka-tp is fully re-imported ("redo karlsruhe",
  786 docs — cheap), the BW import is new. The HTTP response key stays
  `notes` (client compatibility), now carrying the combined text.
- `tools/pgImport.php`:
  - imports map `license_id` → `licenses` rows (upsert by uri, per-run
    cache) and the `date`/`latest` harvest timestamps (epoch ms in JSON, UTC
    datetime strings in CSV, non-numeric → NULL);
  - new options `--crawled <ts>` and `--location <str>` as batch defaults
    for `--csv`/`--json`; a per-row `location`/`geo` key overrides the batch
    default (geo passthrough for future geofixed harvests);
  - new embedding-free ops mode `--delete-portal <id>` (removes a portal's
    rows, reports deleted count).
- Data ops on the deployment database (`[DB]` of
  `/var/www/files/datencafe/config.ini`), in this order:
  1. delete all `govdata` rows — **`ka-tp` rows are preserved**; no govdata
     re-import;
  2. re-import ka-tp (redo): `--json items1-normal-karlsruhe.json --portal
     ka-tp --crawled "2026-03-17 12:00" --location karlsruhe` — the file's
     `license_id` values are imported (identical to the older ka-tp file,
     verified 2026-12-16); re-embeds 786 docs;
  3. import `tmp/items1-bw.json` with `--portal bw --crawled "2026-10-29
     17:34"` (license/location/geo NULL — the harvest carries none);
     ~9,982 docs re-embedded as usual.
- `public/php/agentSearch.php`: results additionally expose `license`
  (license uri or null), `license_label` (label or null), `location`, `geo`
  (jsonb value passthrough), `crawled_at`, `date`, `latest` (ISO-8601
  strings); the trigram signal queries the renamed `notes_description`
  column. The DB results pass through the client unchanged
  (`src/services/agentTools.ts` spreads rows), so the agent sees license and
  freshness like it already does on portal searches.

## Capabilities

### New Capabilities

### Modified Capabilities
- `dataset-search`: index schema gains normalized license references and
  provenance columns (crawled_at/date/latest/location/geo) plus the
  `notes_description` rename; the offline import tooling contract gains the
  license/timestamp mapping, the combined notes/description corpus text,
  crawl/location options and the embedding-free portal-deletion mode; the
  response contract gains the metadata fields.

## Impact

- `tools/pgImport.php` — schema DDL (licenses table, agent_docs columns +
  rename), import mapping (license date/latest/description merge),
  `--crawled`/`--location` options, `--delete-portal` mode.
- `public/php/agentSearch.php` — SELECT with licenses join and renamed
  column, response fields.
- Postgres (deployment `[DB]`, local dev PG18) — data migration: govdata
  deletion, ka-tp full re-import (786 docs re-embedded), bw import (~9,982
  docs embedded+upserted).
- Docs — `docs/agent-assistant.md` (tool usage, metadata notes),
  `docs/phase-08-notes.md`; README corpus wording if it counts portals.
- No client-side code changes (results pass through; `DatasetCard.license`
  already optional). No new dependencies (PHP/pdo_pgsql only).

## Out of Scope

- Re-importing govdata (stop at deletion; the dump is the archive).
- Live `where="portal"` search for `bw` (datasets template/portal config
  stays as is) and any `bw` blacklist entry.
- Populating `geo` values (column ships NULL; ka-tp `location = 'karlsruhe'`
  is the only explicitly requested provenance value; future geofixed
  harvests use the per-row passthrough).
- Changing the embedding model, ranking/weights, or the UI card layout.
- Timezone semantics: `crawled_at` values are owner-given Europe/Berlin wall
  times stored as absolute instants (timestamptz); harvest `date`/`latest`
  are stored as the absolute instants their epoch-ms / ISO-UTC strings
  denote. All three are returned as ISO-8601 with offset.
