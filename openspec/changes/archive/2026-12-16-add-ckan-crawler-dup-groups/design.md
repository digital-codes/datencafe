# Design

## Context

Corpus today: ka-tp (786, stable ids, `name`/`dataset_id` filled), bw
(9,982), readi absent; bw links only 160 rows at readi.de while the live
readi CKAN serves 201 datasets (probed 2026-12-16: `package_search` works,
resources carry landing-page urls `opendata.readi.de/dataset/<uuid>` that
repeat per dataset — sibling resources differ by name). Host overlaps:
`mobil.trk.de` geoserver ws in both ka-tp (124) and bw; bw harvest scripts
(`tmp/getCkanBw.py`, `tmp/getCkanKA_geofix.py`) iterate
`package_list` + `package_show` per package and (optionally) download
mirrors; the ka script additionally skips
`3d-gebaudemodell-der-stadt-karlsruhe` and fixes downloads only (ArcGIS
geojson query parsing, `web5→web6` rewrite, referer headers). `pgImport.php`
already carries mapping + stable ids + sync classification in one
procedural CLI. See proposal.md — Why.

## Goals / Non-Goals

**Goals:**
- One PHP crawler filling the DB from live CKAN APIs with zero downloads,
  reusing the corpus machinery so crawls are as cheap as syncs.
- Duplicates LINKED, not dropped — group association supports >2 copies.
- readi filled as portal `readi`; ka-tp and bw refreshed from their live
  portals at near-zero embed cost.

**Non-Goals:** downloads/mirrors; portal-row deletion on duplicates;
`where="portal"` routing; UI changes; harvesting resource `format`.

## Decisions

### D1: Shared corpus library `tools/pgCorpusLib.php`
The mapping/identity/sync internals (normalizeRow, fileExtMime,
combinedNotes, tsFromHarvest, geoLiteral, flatRow, licenseUpsert +
LICENSE_LABELS, syncKey12, tieBundleHash, fingerprint, normTs,
tieGroupCounts, plainDocId, stampBatchMeta, applySchema, upsertBatch,
embedChunk, normalize, vecLit) move verbatim from `tools/pgImport.php`
into `tools/pgCorpusLib.php`; both CLIs `require_once` it. `pgImport.php`
keeps its CLI shape (sources/modes) with zero behavior change — verified by
re-running its ka-tp `--sync` idempotently. Rationale: the crawler must
produce byte-identical rows/classifications; copying the code would drift
the moment one side fixes a bug (the mimetype bug was exactly such a drift
 detto). Alternative (crawler embeds its own mini-mapping) — rejected.

### D2: One crawl request per ~1,000 datasets via `package_search`
`GET /api/3/action/package_search?q=&rows=1000&start=N` pages through the
portal (defaults `metadata_modified desc` — stable enough for paging;
`start` advances until fewer than page-size rows return). Datasets arrive
with full `resources[]` — no per-package `package_show` sweep. bw (~2,125
datasets) ≈ 3 requests vs 2,125. Fallback: on a malformed page the tool
retries the page once; a portal that refuses paging rows>100 falls back to
100 per page (rows_max is deployment-configurable). No auth needed for
public portals; the crawl sends a polite User-Agent
(`datencafe-crawler/1.0 (+https://digital-codes.de)`) like ckanapi does.
- Alternative (package_list + package_show loop, like the reference
  scripts) rejected: 2k+ sequential calls per portal for the same data.

### D3: Corpus rows from CKAN JSON — one mapping, same semantics
Per dataset, per resource: the crawler builds the flatRow-shaped dict the
library understands: `package`=dataset.name, `title`=dataset.title,
`notes`=dataset.notes, `license_id`=dataset.license_id, `id`=dataset.id
(dataset_id), and resource-side `name`=rr.name,
`description`=rr.description, `created`/`last_modified`=rr.*
(ISO strings — tsFromHarvest already parses them), `url`=rr.url. The
ka-tp skip list applies per portal config (`skipPackages = 3d-gebaudemodell-
der-stadt-karlsruhe`). Group: dataset.`group` from dataset.groups[0].name (falls back title, else
'' — same rule as the Python scripts). **Collective-portal location
mapping (owner request 2026-12-16)**: readi is a collective portal; the
row's `location` derives from the dataset's CKAN organization — title-led
(`Stadt X`/`Landkreis X`/`Gemeinde X` → lowercased remainder, e.g.
"stadt-ettlingen"/"Stadt Ettlingen" → "ettlingen", "Stadt Rheinstetten" →
"rheinstetten"), slug-prefix fallback (`stadt-`/`landkreis-`/`gemeinde-`),
and cross-city buckets ("Städteübergreifende Daten",
"stadteubergreifende-daten" / übergreifend marker) stay NULL — verified
against readi's live organization list (stadt-baden-baden, stadt-bretten,
stadt-bruchsal, stadt-ettlingen, stadt-rastatt, rheinstetten,
stadt-stutensee, stadteubergreifende-daten). **Karlsruhe geofix upgrade
(owner amendment 2026-12-16)**: the tran-group trk.de geoserver WFS rows
(`service=WFS … outputFormat=csv`, no derived mimetype) are probed at crawl
time with the `outputFormat=json` variant (one-feature request);
FeatureCollection → mimetype `geojson` (raw JSON → `json`) AND the stored
url is rewritten to the json variant — "we don't store links that promise
one format and deliver another". Because the url is part of the stable
identity, upgraded rows change ids once (new id under the json url, old
csv-id rows report gone and prune in the same run); later crawls map
consistently. ka-tp/bw rows keep their
CLI-`--location`/NULL behavior. Rows then
flow through the SAME classification as `--sync`: stable id, fingerprint
diff → refresh metadata (incl. crawl stamp), re-embed only changed/new.
Unchanged-row metadata refresh uses the crawl time as the new `crawled_at`
(the historical ka-tp/bw stamps were the Python-harvest times; a live crawl
stamps the live crawl — documented consequence).

### D4: Duplicate association = shared hash group + membership column
`dup_groups(id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, k text NOT
NULL UNIQUE)`; `datasets.dup_group_id int NULL REFERENCES dup_groups(id)
ON DELETE SET NULL`. Group key `k = sha1(name|url)` — full sha1, NOT the
12-char id truncation, so the association is robust to id-scheme variants.
Maintenance is a single SQL step after each crawl/sync/flush:
"regroup" = recompute membership from scratch in one statement pair:
`UPDATE datasets SET dup_group_id = NULL` → insert group rows for each
distinct k over non-null (name,url) docs → point members. At 10.8k rows
this is milliseconds and keeps groups exact (no incremental bookkeeping
bugs; prunes/crawls/syncs all converge to the same state). Cleanup of
empty groups rides the same statement. `rid`-based future rows: identity
stays name+url (the resource uuid is not stable across portals sharing a
resource copy — actually each portal's copy HAS its own resource uuid, so
k=name|url is the only cross-portal identity — documented).
- Alternative (pair/link table datasets×datasets) rejected: ≥3-way
  copies need transitive merging; a group table is flat and cheap.

### D5: Search response `dup_count`
`agentSearch.php` SELECT (outer, post-pool) gains:
`(SELECT count(*) FROM datasets d2 WHERE d2.dup_group_id =
datasets.dup_group_id AND d2.id <> datasets.id)` AS dup_count — only
when the row has a group (NULL otherwise, keep keys always present per the
response contract). Membership is precomputed (D4), so this correlated
subquery scans only same-group members (tiny). Response mapping casts
int|null. Docs (agent-assistant §response) gain the key.

### D6: Crawler CLI surface
`php tools/ckanCrawl.php --portal <id> [--url <ckan-base>] [--crawled <ts>]
[--dry-run] [--limit <n>] [--pages-from N]` + the classic `--db*`/`--agent-config`
overrides. Portals from the deployment `config.ini` `[CRAWL]` section:
`portals = readi=https://opendata.readi.de, ka-tp=https://transparenz.karlsruhe.de,
bw=https://www.daten-bw.de`; the skip list rides the same section
(`skipPackages.ka-tp = 3d-gebaudemodell-der-stadt-karlsruhe`). `--dry-run`
fetches pages and counts/maps rows but writes nothing. The crawler prints
the same sync-style report (`crawled portal readi: refresh=X changed=Y new=Z
pages=P requests=R`).

## Risks / Trade-offs

- [Full regroup on every crawl] → one UPDATE + one INSERT per distinct k
  over ≤10.8k rows — negligible; correctness beats incremental bookkeeping.
- [Portal paging drift] → rows moving between pages during a long crawl
  could duplicate a dataset across pages → the stable id makes the second
  occurrence an idempotent upsert, harmless at teaching scale.
- [readi landing-page urls repeat per dataset] → identity includes the
  resource name, so siblings stay distinct; mimetype derives '' (no
  extension) — acceptable (landing pages are not files).
- [Fingerprint false changes on first readi crawl] → none: all readi rows
  are inserts (new portal); bw/ka-tp re-crawls compare against stored rows
  built from the same harvest semantics.
- [ka-tp live portal diff] → the live portal may have shifted since the
  owner's March harvest; sync surfaces changed/new/gone honestly (changed
  rows re-embed — bounded by the diff size; expect a few).

## Migration Plan

1. Extract `tools/pgCorpusLib.php` (D1); rerun `tools/pgImport.php --sync`
   on ka-tp to prove no behavior change.
2. Schema (rides the library applySchema): `dup_groups` +
   `datasets.dup_group_id`.
3. Crawler config: `[CRAWL]` in `/var/www/files/datencafe/config.ini` +
   `config.ini.example`.
4. Run: `--dry-run` readi, then real crawl readi; then ka-tp and bw re-crawls
   (unchanged-heavy); verify duplicates links (trk/mobiData hosts) and
   search `dup_count`.
5. Docs: `docs/agent-assistant.md` (crawler usage + duplicate context),
   `docs/phase-08-notes.md` (python scripts → crawler hand-over).

Rollback: drop `dup_group_id`/`dup_groups` (additive); readi rows removed
via `--delete-portal readi`.

### Third-party dependency changes (rule)
None — curl + pdo_pgsql core only; `ckanapi`/pandas stay Python-side legacy.

## Open Questions

None.
