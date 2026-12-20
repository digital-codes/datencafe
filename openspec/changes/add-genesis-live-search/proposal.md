# Proposal — add-genesis-live-search

## Why

The agent workbench currently searches two corpora: the indexed Postgres
harvest (hybrid vector/trigram, `public/php/agentSearch.php`) and, since
`add-govdata-remote-search`, the live CKAN catalog of GovData. The
statistical core of German public data — **GENESIS-Online**
(`genesis.destatis.de`, the Statistik des Bundes — 500+ statistics,
thousands of tables, cubes and time series) — is not covered by either
corpus and is far too large and update-active (new data feeds daily, cf.
the landing page's "Neue Daten" list) to import into the search database.

The user has completed the free GENESIS-Online service registration, so
the API is available: POST-only REST/JSON (the GET methods and SOAP were
retired 2025-07-15 per the official notice). Live probes 2026-12-20
verified: the search service `find/find` is **anonymous and CORS-open**
(origin echo, no credentials needed), while data and metadata services
require the registered account → a remote-live integration mirrors the
GovData pattern minus the DB fallback.

## What Changes

- **Live search** of GENESIS for tables/statistics by term through
  `find/find` (browser-direct, no login, bounded `pagelength`), with the
  existing `search_datasets` tool surface gaining a `genesis` portal scope
  (portal entry of a new `type: "genesis"` dispatched in `ckanSearch`).
- **Data access** for a search hit through a new read-only agent tool
  (`get_genesis_data`): bounded JSON preview plus a loader-friendly
  same-origin GET URL that streams the table as CSV — served by a new
  JWT-gated PHP endpoint (`public/php/genesisData.php`) that holds the
  registered credentials server-side (config.ini `[GENESIS]`) and caches
  downloads per table. No new agent node types: the existing
  `loadcsv`/`loadjson` loaders ingest the URL unchanged.
- **Honest degradation**: anonymous search works on the static site; the
  gated data path requires the optional server+proxy setup and fails with
  a named error that says so — never a silent DB fallback (live scopes
  stay distinct from the corpus, as for GovData).
- Result rows carry `search: "genesis-live"` and the trace chip badges the
  hit count, consistent with the GovData live contract.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `dataset-search`: adds the GENESIS live portal type (anonymous term
  search), its result contract, the server-gated data-download path with
  server-held credentials, and the loader-bridge URL behavior.
