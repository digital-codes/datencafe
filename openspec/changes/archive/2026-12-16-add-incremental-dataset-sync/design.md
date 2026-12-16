# Design

## Context

The corpus (786 ka-tp + 9,982 bw rows, 10768) was reset and enriched on
2026-12-16 (archived change `2026-12-16-add-license-and-crawl-metadata`):
`agent_docs` carries license references, `crawled_at`/`date`/`latest`,
`location`, `geo` and the combined `notes_description` text. Docs ids are
positional (`portal:package:rowidx`). Field audit 2026-12-16 across
`items1-govdata-de.csv`, `tmp/items1-bw.json`,
`items1-normal-karlsruhe.json`: resource `hash` 0% everywhere,
`last_modified` ~0%/0%/29%; `(package, name, url)` unique per row
(govdata: 133 exact-duplicate rows of genuinely identical links),
`name` 96%+/99.9%/100%, `url` 99%+/99.6%/100%. The harvest scripts fetch
resource uuids (`rr`) but do not export them; `id` = dataset id. See
proposal.md — Why.

## Goals / Non-Goals

**Goals:**
- Ids that survive harvest insertions/reorderings; portal-agnostic
  classification (unchanged/changed/new/gone) on the smallest common
  metadata subset.
- No embedding calls for unchanged rows — sync cost ≈ changed + new rows.
- Zero-loss, no-re-embed migration of the existing positional-id corpus.

**Non-Goals:** content hashing (download+verify) for invisible file edits;
harvest script edits (owner side, hand-over note only); mirror bookkeeping;
govdata re-import; response-surface changes.

## Decisions

### D1: Identity key and tie separation (owner decision 2026-12-16: descriptive over numbering)
`id = <portal>:<package>:<key12>` with
`key12 = substr(sha1(name . "|" . url), 0, 12)` (12 hex chars — collision
risk ~0 at 10.8k-row scale). Fingerprint fields are excluded from the base
key, so a changed row keeps its id and is updated in place.
- **Tie groups** (rows sharing package+name+url) resolve by a short hash of
  the row's descriptive bundle — `description`/`notes_description`,
  `created`, `last_modified` (sha1, 6 hex chars), NOT sequence numbers:
  verified in the data (2026-12-16, first 200k govdata rows) that every tie
  group separates fully on this bundle (ka-tp never ties — age-range files
  like "unter 3", "3-5 Jahre" differ in `name`/`url` already; govdata tie
  rows differ in their full notes/created even when titles and links match).
  Time-series periods are selected downstream by the stored `date`/`latest`
  columns and notes text — the id discriminator only guarantees stability
  and uniqueness, never selection semantics ("select by date period, not by
  number").
- Residual risk (documented): if a tied row's *descriptive bundle* changes,
  its id changes — the sync then sees a "new" row and reports the old id as
  gone (cleaned by `--prune`, reported without). Accepted: tied-row metadata
  edits are portal-side rare events and the classification makes them
  visible, not silent.
- When a row carries `rid` (future harvests export the resource uuid),
  the id becomes `<portal>:<rid>` — no ties possible; `rid` stored as-is.
- Alternative (positional ids + offset windows) rejected: cannot survive
  mid-package inserts. Alternative (`-2`/`-3` sequence suffixes) rejected
  per owner review: numbering is unstable under group reordering and
  conveys nothing; descriptive/timestamp separation is what the data offers
  (govdata calendar periods, ka age ranges).

### D2: Classification in PHP, one pass
Sync loads the portal's stored rows once (`id, package, title,
notes_description, mimetype, url, license uri, date, latest, name, rid, embedding`
— ~10.8k rows ≈ 50 MB with vectors, fine) into a map keyed by the new
scheme, classifies the streamed harvest rows in PHP, and flushes per batch:
- new → embed + insert;
- changed (fingerprint differs) → embed + update in place;
- unchanged → metadata refresh (`crawled_at`, plus `date`/`latest`/
  `dataset_id` when they changed) via a metadata-only UPDATE, no embedding
  call;
- gone → reported; deleted only with `--prune` (single DELETE per id,
  transaction-wrapped).
Fingerprint = sha1 over the joined content fields (title, notes_description,
group_name, mimetype, url, license uri, name, date-literal, latest-literal).
An optional fingerprint column is NOT stored — it is recomputable from
stored values, keeping the schema minimal.
- Alternative (SQL-side set operations) rejected: fingerprint text is
  awkward in SQL and the corpus fits in memory at teaching scale; govdata
  (496k) would need the streaming variant documented in the report path —
  acceptable because govdata is intentionally out of the corpus.

### D3: Legacy re-key migration (no re-embed)
First sync run: stored rows carry positional ids. Migration pass maps each
old row → new id (= key from title-matched harvest row or, when the name
column is still NULL, from `(package, url)` name lookup); on fingerprint
match the embedding is copied to the new id (INSERT new + DELETE old in one
transaction). Rows whose harvest counterpart is changed/gone follow the
normal classification (re-embed/delete). One-time migration marker: the
presence of `name IS NULL AND id NOT LIKE` … is unreliable; instead the run
report prints re-keyed counts — re-running is idempotent because positioning
ids only exist once.
- Alternative (migrate on any import) rejected: plain reimports (users
  without --sync) must keep working against positional ids.

### D4: Modes and flags
`--sync` on `--csv`/`--json` requires `--portal` as today; `--prune`
implies `--sync`; `--dry-run` prints the would-be classification counts and
lists (bounded to 20 each) without writes or embedding calls. The report
shape: `sync report: unchanged=N changed=M new=K gone=G` + lists; exit code
stays 0 on plain classification.

### D5: Schema additions
`ALTER TABLE agent_docs ADD COLUMN IF NOT EXISTS name text, ADD COLUMN IF
NOT EXISTS rid text, ADD COLUMN IF NOT EXISTS dataset_id text` (all
nullable; `name` filled on every sync/csv/json import when the harvest
carries it, `rid` only when future harvests export the resource uuid,
`dataset_id` from the harvest's `id` — the CKAN dataset uuid, one per
package, 100% filled in all three portals; flat stores → NULL). `dataset_id`
rides the search response: `agentSearch.php` SELECT + result mapping add
the key (`package_show?id=<dataset_id>` is the agent's live update check —
owner request 2026-12-16); the response key is always present, NULL when
unset. No new index (sequential scan fine at 10.8k rows; govdata-scale
users would add one). PG15-compatible, idempotent, rides the existing
applySchema step.

### D6: Client compatibility
Response `id` values change format (opaque strings) — the client does not
parse them (`DatasetCard.id` optional passthrough); the added `dataset_id`
key is additive (records pass through verbatim in `agentTools.ts`); `notes`,
metadata keys and all score fields unchanged. No `src/` edits.

## Risks / Trade-offs

- [Invisible content edits on bw/govdata] → metadata fingerprint cannot see
  in-place file changes without `last_modified`/`hash`; documented
  limitation; revisit with download+hash if freshness matters.
- [Tie-group permutation on govdata duplicates] → contents identical or
  near-identical; accepted at teaching scale (D1).
- [Old harvests without `name` for legacy matching] → migration falls back
  to `(package, url)` lookup; collisions classify as changed (safe: re-embed).
- [Memory of full-portal map] → ~50 MB at current scale; govdata-scale
  sync would stream per package instead (documented, not built).

## Migration Plan

1. Schema: `name`/`rid` columns added idempotently by the tool.
2. First sync run on the deployment DB (ka-tp, then bw): re-key + classify;
   verify counts (unchanged=10,768? minus owner-side changes) and that no
   embedding call happens for unchanged rows.
3. Docs: sync usage in `docs/agent-assistant.md`; hand-over note for the
   owner's harvest scripts (export `rr.id` as `rid`) in
   `docs/phase-08-notes.md`.

Rollback: the old positional rows are gone after re-key; restore the dump
(or full re-import of both harvests, ~5 min) if the new scheme must go.

### Third-party dependency changes (rule)
None — no dependency is added or removed; PHP CLI on core `pdo_pgsql` only.

## Open Questions

None.
