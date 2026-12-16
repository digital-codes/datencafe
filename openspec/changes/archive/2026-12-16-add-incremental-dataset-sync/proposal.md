# Proposal

## Why

Corpus updates currently mean full re-imports, and the document id
`<portal>:<package>:<rowidx>` is **positional**: a re-harvest that adds or
removes one row mid-package shifts every following row index, so identities
change, "changed" is indistinguishable from "moved", and unchanged rows get
needlessly re-embedded. A verified field audit (2026-12-16) across the three
portals (govdata, bw, ka-tp) shows the CKAN spec is implemented unevenly —
`hash` is empty everywhere (0%), `last_modified` at ~0%/0%/29% — so change
detection must ride the smallest common subset all portals fill reliably:
`(package, resource name, url)` identity plus `created`-based `date`/`latest`
and the metadata we already store.

## What Changes

- **Stable, content-derived document identity**: sync mode keys rows by
  `(package, name, url)` (verified unique per row in all three harvests;
  133 exact-duplicate govdata rows tiebreak deterministically), producing ids
  stable across reorderings and insertions. When a future harvest provides
  the CKAN resource uuid (the harvest scripts fetch but currently drop it),
  the importer uses it instead (nullable `rid` column, passthrough).
- **New columns**: `name text` (resource name — identity component), `rid
  text` (resource uuid when provided) and `dataset_id text` (the CKAN
  **dataset uuid** from the harvest's `id` column — one per package, 100%
  filled in all three portals); idempotent DDL. Search results expose
  `dataset_id` so the agent can check a surfaced dataset for updates via
  live CKAN `package_show` by id (owner request 2026-12-16).
- **Incremental sync mode** (`--sync` on `--csv`/`--json` imports): per
  portal, classifies each harvested row against the stored corpus —
  unchanged / changed / new — and reports rows gone from the harvest.
  Unchanged rows skip the embedding endpoint entirely (metadata columns like
  `crawled_at` still refresh); only changed/new rows re-embed. `--prune` (opt-in,
  default off) deletes rows gone from the fresh harvest; govdata-scale safe.
- **Legacy id migration**: the first sync run re-keys existing
  positional-id rows to the new scheme, **copying stored embeddings**
  (no re-embed) when the fingerprint matches — one cheap pass over ~10.8k
  rows.
- No client-facing response change (`notes` key, metadata keys unchanged;
  ids remain opaque strings).

## Capabilities

### New Capabilities

### Modified Capabilities
- `dataset-search`: document identity becomes content-derived (with
  resource-uuid passthrough); the corpus gains `name`/`rid`/`dataset_id`
  columns; search results expose the dataset uuid; the import tooling
  contract gains the incremental sync mode (classification, embed-skipping,
  gone-reporting, opt-in prune) and a no-re-embed legacy re-key migration.

## Impact

- `tools/pgImport.php` — identity/fingerprint logic, `name`/`rid` columns,
  `--sync`/`--prune` modes, legacy re-key migration.
- Postgres (deployment `[DB]`) — two added columns; re-keyed ids; sync run
  against fresh harvest files.
- Docs — `docs/agent-assistant.md` (sync usage), `docs/phase-08-notes.md`
  hand-over note for the owner's harvest scripts (export `rr.id`).
- No client code changes; no new dependencies (PHP/pdo_pgsql only).

## Out of Scope

- Harvest script changes (owner files outside this repo, e.g.
  `/mnt_ai/data/odd26/DatenPortale/**`) — the importer accepts resource
  uuids when a future harvest exports them; the hand-over note documents
  the one-line export patch.
- Download-and-hash content-change detection (bw/govdata edit files without
  touching metadata; only content hashing would catch it — outside the
  smallest-subset requirement, documented limitation).
- A `mirror` column for tp-style local mirror paths (nothing in the
  incremental requirement needs it; revisit only if mirror bookkeeping from
  the DB is wanted).
- govdata re-import; live-portal search; UI changes.
