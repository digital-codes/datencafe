# Proposal

## Why

The dcaf search corpus is now structured (11,310 documents over three
portals: bw 9,982 / ka-tp 788 / readi 540, with 13 CKAN groups, 8 mapped
locations, 2,361 packages and 571 cross-portal duplicate groups), but the
hybrid search only understands free text plus the single legacy `portal`
parameter. The corpus' strongest teaching angles stay unreachable: narrowing
"Natur in der Region" to one city, comparing equivalent municipal datasets
across citties, or proposing combinations (sibling resources of one dataset,
similar datasets, counterparts elsewhere). The assistant also cannot steer
the user with filter affordances — everything must be typed as prose.

## What Changes

- **Facet metadata endpoint** (`public/php/agentSearch.php`, `facets:
  true` request field): distinct portal / location / group values with
  document counts, each count honoring the other active filters (own
  dimension excluded — standard facet-count semantics); a package facet
  mode that resolves package names by word/prefix match (typeahead,
  capped) instead of listing all 2,361.
- **Facet filters on the hybrid search** (BREAKING none — additive):
  request gains `portal` (string, kept), `portals` (string[]), `locations`
  (string[]), `groups` (string[]), `packages` (string[]) — all hard WHERE
  filters applied inside the ANN candidate pool and the rerank/facet
  queries; multi-valued filters OR-join, cross-filters AND-join. Facets
  honor all filters except their own dimension.
- **Related-dataset endpoint** (`public/php/agentRelated.php`, new,
  JWT-gated): given a seed document id from a previous search result, one
  bounded query per mode — `siblings` (other resources of the same CKAN
  dataset, nearest to the seed embedding), `similar` (embedding neighbors
  with a configurable minimum similarity, excluding same dataset/dup
  group), `equivalents` (same-resource duplicates via `dup_groups` plus
  title/package twins in other portals/locations, best match per portal +
  location), returning the search-result shape plus `related` kind and
  per-result rationale fields (`dup_count`, `location`, `dataset_id`).
- **Agent tool surface**: `search_datasets` accepts the facet filters (and
  a `facets` flag); new read tool `find_related_datasets` with the three
  modes; both documented in the locale tool descriptions.
- **Filter chips in the agent pane**: a chip row (portal, location, group
  — values from the facets endpoint) above the assistant input; toggling a
  chip constrains subsequent searches deterministically (client merges
  active chips into `search_datasets` calls; explicit tool arguments win
  over chips). Package filtering stays agent-side (typeahead via the
  facets endpoint, not chips — 2,361 values do not fit a chip row).
- **Assistant prompt updates** (locale JSON, de/en): the search stage
  teaches filter-aware narrowing (suggest chips when results are too
  broad, confirm active filters) and three combination patterns —
  load several sibling resources of one dataset (complementary formats),
  contrast a dataset with similar ones, and compare equivalent datasets
  across locations (e.g. the same municipal statistic for Karlsruhe vs
  Bruchsal). Dataset cards carry portal/location/license/format meta and
  duplicate hints so recommendations can cite them.
- **Credits**: the facet/related mechanics borrow documented patterns from
  ParadeDB `pg_search` (facets/aggregates in Postgres), the Supabase
  hybrid-search pattern (pgvector + lexical fusion) and CKAN
  `package_search` facet semantics; pgvector's own README guides the
  similarity-neighbor queries. Credits go to README.md and
  docs/agent-assistant.md.

## Capabilities

### New Capabilities

(none — the new endpoint and UI fold into the existing dataset-search and
agent-assistant capability boundaries)

### Modified Capabilities
- `dataset-search`: the search request contract gains facet filters and
  facet metadata; a new bounded related-datasets endpoint (JWT-gated,
  pgvector-based modes siblings/similar/equivalents) joins the Postgres
  backend surface; area-filter interactions with the ANN pool are
  specified.
- `agent-assistant`: the assistant tool surface gains facet filters on
  `search_datasets` and the new `find_related_datasets` tool; the pane
  gains filter chips backed by a client-side filter state; prompts gain
  the combination-proposal and chip-cooperation guidance; dataset cards
  carry the extended metadata.

## Impact

- `public/php/agentSearch.php` — filter parsing, facet modes (no schema
  change; indexes: one b-tree on `portal` already implicit, new b-tree
  indexes on `location` and `group_name` for facet scans).
- `public/php/agentRelated.php` (new) — reads `datasets`/`dup_groups`,
  same `[DB]` + JWT handling as agentSearch.
- `src/services/agentTools.ts` — tool schemas/executors.
- `src/services/agent.ts` + `src/services/searchFilters.ts` (new tiny
  reactive store) — chip filter state, injection into search calls,
  extended `DatasetCard`.
- `src/components/agent/AgentPane.vue` — chip row UI (hand-rolled, like
  the existing trace chips).
- `src/assets/agent/prompts.{de,en}.json` — stage/tool text updates;
  `public/php/config.ini.example` — `[SEARCH]` related-mode knobs.
- `README.md`, `docs/agent-assistant.md` — usage + credits.
- Postgres — two b-tree indexes only; **no schema change**, no re-import.

## Out of Scope

- Any change to the corpus schema, import/crawler tooling or embeddings
  (no re-embedding, no re-import; the dcaf fills of 2026-12-16 stand).
- Multi-select portal chips (`portal` stays single-valued on the wire for
  backward compatibility; the pane offers one portal chip at a time).
- A mimetype/format facet (2,522 of 11,310 rows carry no usable format
  string; a facet there would read as broken).
- Geospatial queries (the `geo` column is populated only via future
  imports; 0 rows today).
- Ranking-fusion rework (RRF etc.) — the weighted vector/trigram blend
  stays as is.
- Live-portal search (`where="portal"`) unchanged — facets apply to the
  indexed corpus only.
- Any service-worker/PWA shell or canvas/pipeline behavior changes.
