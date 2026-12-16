# Design

## Context

The dcaf corpus (filled 2026-12-15/16) is structured: 11,310 documents
(bw 9,982 / ka-tp 788 / readi 540), 13 CKAN group slugs, 8 locations
(baden-baden, bretten, bruchsal, ettlingen, karlsruhe, rastatt,
rheinstetten, stutensee), 2,361 distinct packages, 571 duplicate groups
(1,737 member documents), 2,475 distinct dataset uuids — every row
carries one (verified 2026-12-16: 11,310/11,310 with dataset_id; no
uuid spans >1 portal, cross-portal equivalence rides dup_groups +
title twins instead). The hybrid
search (pgvector HNSW pool + pg_trgm rerank, agentSearch.php) ignores all
of that structure. This change makes it addressable — server-side facets
and filters, a related-dataset endpoint, chip UI, and prompt guidance.

## D1 — Endpoint surface (public/php/agentSearch.php, additive)

- Request gains `portals` (string[]), `locations`, `groups`, `packages`
  (string[] each), plus `facets: true`. Existing `portal` string stays
  (AND-joins `portals`). Validation: arrays of non-empty strings, max 12
  values per field; anything else → 400 JSON before any DB work (same
  error envelope as today).
- Filter WHERE fragments are prepared once and bound into BOTH the ANN
  pool subquery and the outer query:
  - `portal IN (…)` — portal fragments share the HNSW-friendly shape
    `WHERE <filters> ORDER BY embedding <=> v LIMIT pool` (11k rows today;
    the filter is applied during the HNSW scan, see D6 for the 500k case).
  - `location IN (…)` / `group_name IN (…)` / `package IN (…)` — equality
    OR-joins; cross-field AND (spec semantics).
- The result row shape is UNCHANGED (no new keys in ranked results) — the
  card metadata fields (`location`, `dup_count`, dataset_id, license…)
  already ride the response from the 2026-12-16 changes.

## D2 — Facets (own-dimension exclusion, query-text independence)

- `facets: true` runs ONE extra aggregation (after the ranking fetch):
  `SELECT <dim>, count(*) FROM datasets WHERE <all filter fragments but
  the facet dim> GROUP BY <dim> ORDER BY count DESC, <dim> ASC LIMIT 20`
  per field portal/location/group.
- Why not reuse the ANN pool for counts: facet counts must be stable when
  the query text changes (spec scenario) and meaningful for narrowing
  BEFORE a good vector pull exists; a GROUP BY over the filtered
  partition is cheap with the new b-tree indexes (D6). At 11k rows the
  extra query is sub-10 ms; on smaller corpora like today's dcaf (11,310
  rows, govdata's 495k rows dropped 2026-12-15 due to size) scaling is a
  non-issue — the portal/area b-trees keep the aggregation bounded to the
  filter's own partition should a large-corpus re-import ever return.
- Package facet: `SELECT package, count(*), min(title) FROM datasets
  WHERE <other filters> AND package %slug OR package ILIKE slug% GROUP BY
  package` style — actually: `word_similarity(:pkg, package) >= 0.35 OR
  package ILIKE :prefix || '%'`, ordered by word_similarity DESC, LIMIT
  10 (trigram index on package? no — packages are 2,361 distinct short
  strings, a filtered scan is fine; no extra index).
- `facets` may be requested alone (empty results array, ranks skipped) —
  the pane bootstraps chip values with one such call per session.

## D3 — Related endpoint (new file public/php/agentRelated.php)

- Same skeleton as agentSearch (CORS headers, JWT authCheck + parseToken,
  accessLib config, [DB] resolution). NO embedding endpoint (uses the
  seed's stored embedding). Body: `{id, mode, rows?, portals?/locations?/
  groups?/packages? (optional area context)}`. `rows` clamps 1..6.
- Seed resolution: `SELECT id, portal, package, title, dataset_id,
  dup_group_id, location, embedding FROM datasets WHERE id = :id`; no row
  → 404 JSON. Area-context filters that would exclude the seed → 400.
- **siblings**: set = rows with `dataset_id = seed.dataset_id` (fallback
  `portal = seed.portal AND package = seed.package`) and `id <> seed.id`,
  `ORDER BY embedding <=> seedVec LIMIT rows` (the corpus is fully
  embedded, so every candidate ranks; a NULL-embedding row simply cannot
  appear — acceptable degradation, none exist today).
- **similar**: nearest over the whole corpus minus self-set boundaries:
  `WHERE id <> seed AND COALESCE(dataset_id,'') <> seed.dataset_id AND
  dup_group_id IS DISTINCT FROM seed.dup_group_id AND (1 - (embedding <=>
  :v)) >= :minSim ORDER BY embedding <=> :v LIMIT :rows`. Default
  `relatedMinSimilarity` 0.55 from `[SEARCH]` (deployment-tunable).
- **equivalents**: two branches, merged client-visibly via `related_score`
  provenance:
  1. exact copies: `dup_group_id` == seed's (may span portals),
  2. title twins: `word_similarity(:seedTitle, title) >= :twinSim`
     (committed default 0.55) AND NOT (same dataset_id) AND (portal <>
     seed.portal OR COALESCE(location,'') <> COALESCE(seed.location,'')),
     ranked by (trigram title sim + 0.5 × vector sim to seed)/1.5.
  Then take the best rank per (portal, COALESCE(location)) via
  `DISTINCT ON` and return up to `rows` total, exact copies first. The
  seed's own row never returns.
- Response: `{status:'ok', results:[…search-result shape…, related,
  related_score]}` — the shared column list is factored into one PHP
  constant/array, mirrored from agentSearch (no HTTP include of
  agentSearch; copy the mapping into agentRelated plus a header comment,
  consistent with the local-helper convention agentSearch already uses
  for parseTokenFull).
- If D3 grows conflict with future rate limits: single well-shaped query
  per request, `PDO::ATTR_TIMEOUT` 10 s, 502 on DB failure like search.

## D4 — Client search/filter plumbing

- `src/services/searchFilters.ts` (new, ~60 lines): reactive
  `{portal: string|null, locations: string[], groups: string[]}` +
  `toggle/set/clear` + `active()`. No imports from agent/agentTools
  (avoids the agent→prompts→tools import triangle); AgentPane and
  agentTools both import it.
- `agentTools.ts`:
  - `search_datasets` manifest + executor gain the five filter fields and
    `facets`/`facetPackage` (match string). Injection: `ckanSearch()`
    merges `searchFilters().active()` for any field the model did NOT
    pass (explicit args win, spec scenario); the same merged values are
    stamped into the returned rows as `filterEcho` so the model can
    confirm the scope honestly in prose.
  - New read tool `find_related_datasets` → `callAgentRelated()` (same
    JWT fetch helper shape as `callAgentSearch`).
- `agent.ts`: `DatasetCard` gains optional `location?: string`,
  `dupCount?: number`, `related?: string`, `relatedScore?: number`;
  tryParseEnvelope card mapping tolerates absent fields (small models).
  The state anchor builder appends ONE line when chips are active:
  `AKTIVE FILTER: portal=…, locations=…, groups=…` (en), so the model
  acknowledges scope without a new round-trip.

## D5 — Chip UI (AgentPane.vue)

- One row `.agentFilters` above `.agentInput`, rendered when open; plain
  `<button class="chip">` + the existing `.chip` CSS family (consistent
  with trace chips — no Vuestic import needed, no new dependency).
- Chip groups: 1 portal select-group (Alle + the ≤3 portal facets),
  location chips (≤8 here; cap 12 anywhere), group chips (≤13; cap 12)
  with display names from a small de/en map (agri→"Agriculture /
  Landwirtschaft"…, unknown slugs fall back to the raw value) + counts,
  and one reset chip. Facet data is fetched once per session (after
  login, when the pane first opens) via `search_datasets`' facets mode
  from the tool side — the pane calls the same `callAgentSearch` helper
  directly (thin export from agentTools, not a second fetch stack).
- Horizontal scroll on narrow screens (chip row never pushes layout; the
  drawer keeps its fixed heights).

## D6 — Postgres indexes + scale

- Two new b-tree indexes, applied idempotently by the tooling's
  applySchema (the same routine the crawler/importers call — schema
  stays in pgCorpusLib): `CREATE INDEX IF NOT EXISTS datasets_location_btree
  ON datasets (location)` and `datasets_group_btree ON datasets
  (group_name)`. Portal b-tree: composite `(portal, package)`? Packages
  are filtered but without indexes at 11k rows a plain scan beats a
  second index; add `(portal)` only when a large-corpus re-import
  returns — otherwise skip. Documented, not built, to keep this change
  no-op on tools. Facet arrays capped at 20 and package typeahead at 10
  bound worst-case response sizes.
- 500k-scale note (hypothetical: govdata's 495k corpus was dropped
  2026-12-15 due to size; no large-corpus re-import is planned): the
  filter-inside-HNSW scan degrades gracefully; if a filter gets very
  selective (e.g. one location of a 500k corpus), the pool subquery may
  scan past `hnsw.ef_search` results before finding pool hits — pgvector
  issues iterative scans for post-0.8 versions; for older ones the pool
  LIMIT is raised ×10 when any filter is active (cheap guard, one
  constant).

## D7 — Prompt text changes (locale JSON only)

- `stages.search` (de/en) gains: filter acknowledgment (narrowing advice
  grounded in facet counts), combination patterns via
  find_related_datasets — siblings (complementary formats of one dataset),
  similar (alternates for contrast), equivalents (cross-location/cross-
  portal comparison as the LEARNING GOAL, name a concrete comparison
  phrasing), plus the "never promise unread resources" reminder.
- `tools.search_datasets` / `tools.find_related_datasets` descriptions
  document the new parameters and modes.
- `texts.activeFilterLine` style additions stay out of prompts JSON where
  code already templates them (state anchor line is code-side, labels
  via texts).
- de/en stay in sync (same keys); agentPrompts.test keeps the merge
  contract green.

## D8 — Credits (borrowed ideas, no copied code)

No code is copied; the mechanics follow published patterns and deserve
attribution in README.md (new "Credits & Prior Art" section) and
docs/agent-assistant.md:

- **ParadeDB `pg_search`** (Apache-2.0) — in-Postgres faceting/aggregate
  counts shaped the facet endpoint's "SQL aggregation next to search,
  not a second system" approach. https://github.com/paradedb/paradedb
- **Supabase "Hybrid search" pattern** (Apache-2.0) — vector + lexical
  fusion with one SQL function and filter plumbing; the weighted blend
  predates this change, the filter-partitioned pool refinement follows
  their documented guidance. https://supabase.com/docs/guides/ai
- **CKAN `package_search` facet semantics** (AGPLv3; concept reference
  only) — facet counts honoring other active filters, own-dimension
  exclusion and schema-organized `facet.field` behavior. The related
  modes generalize CKAN's "resource of the same dataset / same
  organization" relations. https://docs.ckan.org
- **pgvector** (PostgreSQL License, Andrew Kane) — `<=>`/HNSW nearest-
  neighbor and filter behavior; the gradual scan-degradation note in D6
  follows its README guidance. https://github.com/pgvector/pgvector
- **Faceted-navigation UI conventions** (community: Solr/Meilisearch/
  Typesense facet widgets) — chip-organized, count-labeled facet lists
  with own-dimension exclusion; no code borrowed, attribution to the
  documented algorithms (Meilisearch facet distribution is MIT).
- **Reciprocal Rank Fusion** (Cormack et al., SIGIR 2009) — considered
  and rejected for fusion (weights stay); credited as prior art.

## Migration order / dependency removals

- No third-party dependency is added or removed (rule: name them — none
  change). Order: schema indexes (D6) → agentSearch filters/facets (D1–2)
  → agentRelated (D3) → client store/tools (D4) → pane chips (D5) →
  prompts (D7) → docs/credits (D8). Every step keeps
  `npm run typecheck` + vitest green and the PHP endpoints
  `php -l`-clean; the endpoint work is deployed first so the client-keys
  never reference a missing parameter.

## Risks

- Facet counts double-query cost — mitigated by D6 indexes and the
  one-call-per-session bootstrap; measured in tasks.
- Small models misusing new tool fields — descriptions stay short,
  injection makes chips deterministic regardless of model behavior, and
  malformed filter args return ONE 400 error the loop already surfaces.
- Chips + explicit args disagreement — spec fixes the precedence; the
  filterEcho stamp makes the actual scope visible to the model and user.
