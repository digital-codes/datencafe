# Proposal

## Why

Corpus fills today ride offline harvest files produced by two Python
scripts (`tmp/getCkanBw.py`, `tmp/getCkanKA_geofix.py`) that also download
mirrors — heavy, separate tooling, and the portals they serve drifted from
the data (the bw harvest was replaced; readi.de — the Technologieregion
data space the bw rows already link from — is barely covered: 160 bw rows
vs 201 datasets live on the portal). A PHP crawler can fill `datasets`
directly from the CKAN APIs with zero downloads, reusing the corpus
machinery (stable ids, sync classification, licenses), and the portal
overlaps are real: `mobil.trk.de` geoserver resources sit in **both**
ka-tp and bw, and the same municipality files can be linked from readi and
bw at once — so same-resource copies must be cross-linked, not dropped.

## What Changes

- **New crawl tool `tools/ckanCrawl.php`** (PHP CLI, curl + pdo_pgsql — no
  new dependencies, no downloads): crawls a CKAN portal (`package_search`
  paging, 1000 rows/page — one page ≈ 1,000 datasets, not one request per
  package), maps every resource through the corpus mapping (combined
  notes/description text, license normalization, harvest timestamps,
  stable identity) and fills the database directly, classifying like
  `--sync` (unchanged rows refresh metadata without re-embedding; only
  new/changed rows re-embed).
- **Portal configuration** in the deployment `config.ini` (`[CRAWL]`
  section: `portals = readi=https://opendata.readi.de, ka-tp=…, bw=…`),
  per-portal `--crawled` stamp and tie-break of run changes:
  ka-tp keeps its crawl specifics — skip package
  `3d-gebaudemodell-der-stadt-karlsruhe` and keep ArcGIS/geoportal query
  URLs verbatim; the download-only Python fixes (mirror filenames,
  `web5→web6`, ArcGIS referer/param handling) do not apply — the crawler
  downloads nothing.
- **Duplicate-link association (no skipping)**: new `dup_groups` table +
  `datasets.dup_group_id` reference. Documents sharing the same resource
  identity (name + url, the group key is the same hash the stable ids use)
  link to one group row — >2 copies supported (bw + ka-tp + readi at once).
  The association is (re)computed by crawls/syncs; a member change
  inserts/updates group rows idempotently.
- **Search response** gains `dup_count` (int or null): how many other
  documents carry the same resource identity, so the agent can say "2 more
  copies exist (readi, bw)" instead of listing near-identical cards.
- First runs: crawl readi (new corpus — ~201 datasets, embedded once),
  refresh ka-tp and bw from their live portals (mostly unchanged rows, ~0
  embed cost by design). readi rows stamp portal `readi`; `location` stays
  NULL (no portal-wide city attribution), licenses map from
  `package.license_id` as usual.

## Capabilities

### New Capabilities

### Modified Capabilities
- `dataset-search`: index schema gains the duplicate-group association
  (`dup_groups` + `dup_group_id`, response `dup_count`); the offline
  tooling contract gains the live-portal crawler (direct DB fill, no
  downloads, CKAN paging, ka-tp specifics, per-portal crawl stamps).

## Impact

- `tools/ckanCrawl.php` (new) + `tools/pgCorpusLib.php` (extracted shared
  mapping/identity/sync internals from `tools/pgImport.php` — one corpus
  library required by both CLIs, no behavior change to the import tool).
- `public/php/agentSearch.php` — `dup_count` in results.
- Postgres — `dup_groups` table, `datasets.dup_group_id` column;
  readi corpus added.

## Out of Scope

- Any file downloads / mirror maintenance (`files1-*`); the Python scripts
  stay owner-side references.
- Deleting or re-pointing existing bw/ka-tp rows because a readi copy
  exists (duplicates are LINKED, never removed).
- Deduplication by URL only (would wrongly collapse sibling resources of
  one readi dataset sharing the landing-page URL).
- Harvesting CKAN resource `format` fields for precise mimetypes (still
  the documented hand-over; extension derivation unchanged).
- Live-portal search (`where="portal"`) and client-side rendering changes
  (the duplicate info rides the existing JSON passthrough).
