# Tasks

## 1. Schema + tooling groundwork (datencafe)

- [x] 1.1 `tools/pgCorpusLib.php` — extend
  `applySchema()` with the b-tree facet indexes `datasets_location_btree (location)` and
  `datasets_group_btree (group_name)` (CREATE INDEX IF NOT EXISTS, plus
  the dry-run DDL echoes) and factor the shared result-column list
  (portal/package/title/.../dup_count SELECT fragment) into a named
  constant so `public/php/agentSearch.php` and the new related endpoint
  render row shapes identically; verify `php -l tools/pgCorpusLib.php`
  and that the dry-run output lists the new DDL lines only.
  (Adaptation: the const physically lives in
  `public/php/searchRowLib.php` — the deployed dist/php tree ships
  endpoints standalone, no tools/ — and pgCorpusLib requires that one
  definition from the repo tree.)
- [x] 1.2 Local PG18 check of 1.1 (adapted: the deployment role has no
  CREATEDB and pg_hba blocks the postgres db — verified instead as a
  rolled-back transaction directly on dcaf): indexes created, re-run
  idempotent (skip notices), EXPLAIN shows the facet GROUP BY using
  datasets_group_btree, ROLLBACK leaves pg_indexes unchanged; real
  creation recorded for the next deployment tooling run.

## 2. Search endpoint: filters + facets (datencafe)

- [x] 2.1 `public/php/agentSearch.php` — parse/validate the new request
  fields (`portals`, `locations`, `groups`, `packages` as string arrays
  ≤12; `facets` bool) with 400-on-malformed JSON errors, build the
  filter WHERE fragments once and bind them into the ANN pool subquery
  AND the outer query (`portal` string AND-joins `portals`); verify with
  curl on the seeded dcaf deployment: legacy 3-field requests behave
  byte-identically (no facets field → no facet arrays), and a
  location=["karlsruhe"] request returns only matching rows.
- [x] 2.2 `public/php/agentSearch.php` — facet mode: separate GROUP BY
  queries for portal/location/group honoring every OTHER filter field
  (own-dimension exclusion), count-ordered + name-tiebreak, cap 20;
  package typeahead facet (word/ILIKE prefix match, cap 10, empty match
  → empty array); facets-only requests (no rows) answered without the
  ANN query; verify against dcaf: counts match hand-run SQL
  (`SELECT location, count(*) ... GROUP BY 1`), own-dimension exclusion
  holds with locations=["karlsruhe"] active, package facet returns ≤10
  for "mobidata" and [] for "".
- [x] 2.3 Scale spot check (deployment-size shape): run 2.1/2.2 against
  a synthetic corpus enlarged with cross-joined rows (≥100k) and record
  EXPLAIN lines in the task notes — facet queries must use the b-tree
  indexes from 1.1 on the large-corpus shape; if the HNSW filter scan
  degrades, apply the design D6 pool×10 guard constant.
  Done on a 120k temp table (no new databases, rolled back): facet GROUP
  BYs run `Bitmap Index Scan` on the location/group b-trees (never full
  scans); the filtered ANN pool skips HNSW and Bitmap-Scans the filtered
  partition (group/location b-tree) + sort — acceptable, not a 120k
  sequential scan; the unfiltered pool uses `Index Scan using big_hnsw`
  as designed. EXPLAIN (COSTS OFF, 120k corpus, group facet under
  location+portal filters): `Limit -> Sort (count DESC, group_name) ->
  HashAggregate -> Bitmap Heap Scan (Recheck location='karlsruhe',
  Filter group/portal) -> Bitmap Index Scan bigsets_location_idx`;
  portal facet analogously on `bigsets_group_name_idx`; ANN pool
  filtered: `Sort (embedding <=> v) -> Bitmap Heap Scan (Recheck
  group_name='regi') -> Bitmap Index Scan bigsets_group_name_idx`; pool
  unfiltered: `Index Scan using big_hnsw ORDER BY embedding <=> v`. The
  D6 guard (pool ×10 when filters present) is already active from 2.1.

## 3. Related endpoint (datencafe)

- [x] 3.1 `public/php/agentRelated.php` (new) — agentSearch skeleton
  (CORS/JWT/accessLib/[DB] + 502-on-unreachable), seed-by-id resolution
  (404 JSON when missing), modes siblings/similar/equivalents per design
  D3 (dataset_id fallback portal+package; relatedMinSimilarity 0.55 from
  [SEARCH]; equivalents = dup-group copies first then title twins
  word_similarity ≥0.55 + 0.5×vector blend, DISTINCT ON
  (portal, COALESCE(location)), best-per-combination, rows clamp 1..6,
  no-seed-excluded), single shared result-column list from 1.1, rows
  carry `related` + `related_score`; area-context filters that exclude
  the seed answer 400; verify `php -l`, then curl round trips on dcaf:
  siblings of a multi-resource readi dataset, similar ≥0.55 excludes
  same-dataset/dup-group rows, equivalents surfaces a bw twin for a
  ka-tp seed and a cross-location twin within readi, missing id → 404,
  contradictory locations → 400.
- [x] 3.2 `public/php/config.ini.example` — document the `[SEARCH]`
  relatedMinSimilarity knob (+ facet caps note); keep real config.ini
  untouched (deployment-only edit recorded in the hand-over notes).
  Done: [SEARCH] section documents relatedMinSimilarity default 0.55,
  the facet request fields/caps and the three related modes; the real
  deployment config.ini was NOT edited (endpoint default covers it until
  the next deployment window).

## 4. Client tools + filter store (datencafe)

- [x] 4.1 `src/services/searchFilters.ts` (new, typecheck-strict) —
  reactive filter state {portal, locations[], groups[]}, toggle/set/
  reset helpers, `active()` reader; NO imports from agent/agentPrompts/
  agentTools (import-cycle check via `npx madge --circular src/` or the
  typecheck graph); unit-test the store (`tests/searchFilters.test.ts`).
  Done: standalone vue-reactive store (exports readonly state), 5 tests
  green; cycle-safety by construction (imports only `vue`).
- [x] 4.2 `src/services/agentTools.ts` — extend `search_datasets`
  manifest+executor with the five filter fields + `facets`/`facetPackage`
  (validation mirroring the endpoint), client-side chip injection for
  unset fields (explicit args win) and a `filterEcho` stamp on returned
  rows; new read tool `find_related_datasets` (id required, mode enum
  siblings|similar|equivalents, rows clamp) calling the related endpoint
  through a JWT fetch helper symmetric to `callAgentSearch`; export the
  thin `fetchFacets()` helper for the pane; refresh
  `tests/agentTools.test.ts` (manifest shapes, validation refusals,
  injection precedence, related tool happy/error paths).
  Done (incl. 5 fresh tests in `tests/agentTools.test.ts`: manifest
  fields, chip injection + filterEcho stamp, explicit-arg override,
  facets-on-index-only with no keyword fallback, related clamp/contract
  errors; the suite also needs an instance-level jwtVerify override since
  `getToken()` verifies and would clear a fake token mid-test).
- [x] 4.3 `src/services/agent.ts` — extend `DatasetCard` with optional
  location/dupCount/related/relatedScore (+ datasetId/variants for card
  grouping), tolerant card-envelope mapping, and ONE bounded active-filter line in the state anchor when
  chips are active (wording rides `prompts.texts.filterAnchor`, both
  locales); `groupDatasetCards()` merges sibling-resource cards per
  dataset; keep `tests/agentLoop.test.ts` +
  `tests/agentSession.test.ts` green (full suite ran: 307 passed).

## 5. Pane chips + i18n (datencafe)

- [x] 5.1 `src/components/agent/AgentPane.vue` — filter chip row above
  the input: portal select-group, location + group chips with display
  names/counts (de/en group-name map with slug fallback), reset chip,
  facet values bootstrapped once per session via `fetchFacets()` after
  login, disabled/hint state when logged out or backend down, existing
  chip CSS reused (no new dependencies, drawer heights unchanged);
  component behavior covered in `tests/agentPrompts.test.ts`-adjacent
  UI assertions or a light `tests/agentFilters.test.ts`.
  Done: chip row (`agentFilters`, scrollable, hand-rolled CSS) with
  portal/location/group groups + reset; facets bootstrapped on pane-open
  (once per session, never fails the pane); card rendering uses
  `groupDatasetCards()` + extended meta line + related/dup hints;
  `tests/agentFilters.test.ts` (6 tests) covers grouping + anchor line.
- [x] 5.2 `src/locales/de*.json`/`en*.json` + `src/assets/agent/
  prompts.de.json`/`prompts.en.json` — chip/a11y labels and the new
  `texts.filterAnchor` strings; verify i18n keys resolve in both locales
  (`npm run test -- i18n`).
  Done: `searchFilters` section (portal/location/group/reset/all labels,
  copied/variants, 13 CKAN group display names de/en) + `texts.filterAnchor`;
  i18n test green, full suite green.

## 6. Prompt updates (datencafe)

- [x] 6.1 `src/assets/agent/prompts.de.json` + `prompts.en.json` —
  rewrite `stages.search` with: active-filter acknowledgment + facet-
  grounded narrowing advice, the three combination patterns via
  find_related_datasets (siblings → complementary formats of one
  dataset; similar → alternates for contrast; equivalents →
  cross-location/cross-portal comparison as the teaching goal with a
  concrete phrasing example), "confirm chips before searching", and the
  never-promise-unread-resources rule; per the agent.log analysis
  (docs/mockups/README.md) also: explorative data-inventory questions
  answer from facet metadata + one clarifying question (no best-match
  dump), results group into ONE card per dataset with its resource
  variants inside the card, chat reformulation loops (≥2 rephrased
  searches in one session) prompt the narrowing advice, and a requested
  metric not present verbatim in the data triggers an explicit
  approximation disclosure + alternative choice before building; update
  `tools.search_datasets` and add `tools.find_related_datasets`
  descriptions; keep `stages` boundaries (STOP-and-wait) that the loop
  relies on.
  Done: stages.search rewritten in both locales (facet-overview rule,
  chip/scope acknowledgment + reformulation-loop advice, one-card-per-
  dataset grouping with datasetId/dupCount/location meta, three
  combination patterns via find_related_datasets, approximation
  disclosure with the 6/9 example, STOP-and-wait kept);
  tools.search_datasets description updated + tools.find_related_datasets
  added (de/en); cards.datasetCard shape extended; `tests/
  agentPrompts.test.ts` asserts the new rules in both locales (7 tests).
- [x] 6.2 `tests/agentPrompts.test.ts` — assert both locales carry the
  new keys in sync (same key sets, stage text mentions the new tool
  names) so a partial translation cannot break the pane. Done: the
  locale-sync + rule-coverage assertions ride the 6.1 test block; full
  suite green (315 passed).

## 7. Docs + credits (datencafe)

- [x] 7.1 `README.md` — new "Credits & Prior Art" section (ParadeDB
  pg_search, Supabase hybrid-search pattern, CKAN package_search facet
  semantics, pgvector README guidance, Meilisearch/Typesense/Solr facet
  UI conventions, Cormack et al. 2009 RRF as rejected prior art — links
  + licenses, "concepts, no copied code" statement); register the new
  endpoint in the API table if present.
  Done: section added under "Agent assistant" (concepts-only note, link +
  license each, PSL-1.3 cross-reference); no API table exists in README
  so the endpoint registration rides docs/agent-assistant.md (7.2).
- [x] 7.2 `docs/agent-assistant.md` — document the chip lifecycle
  (session-scoped, restart on reload), injection precedence (explicit
  args > chips), the related modes with dcaf examples, config knobs
  ([SEARCH] relatedMinSimilarity, facet caps) and mirror the credits
  block there; verify every documented curl example actually answers as
  written against the seeded deployment. Hand-over note for the NEXT
  agentChat change (out of scope here): dedupe model fallback chains
  (agent.log 2026-12-15 16:31:20 retried the unknown model as its own
  fallback) and give the pane a distinct "model not found" message.
  Done: new section 3a documents facet filters, facets metadata (incl. the
  rows:0 bootstrap), package typeahead, the three related modes with curl
  examples (all four re-run against the seeded deployment with a minted
  JWT — every documented example answers as written), chip lifecycle +
  injection precedence + card grouping, the mirrored credits block and
  the agentChat hand-over notes. Interaction mockups live under
  `docs/mockups/` (real corpus numbers + log-derived rules).

## 8. Full verification (datencafe)

- [x] 8.1 `npm run typecheck && npm run test` green; `php -l` on both
  touched PHP endpoints; curl round-trip script (commented in tasks
  notes, not committed) exercising: legacy request, filter request,
  facets request, facets-only request, all three related modes, error
  paths (malformed filters, unknown id, contradictory area context).
  Done: typecheck clean; vitest 315 passed / 6 skipped (40 files); php -l
  clean on all five touched PHP files. Curl battery executed in-session
  against a seeded `php -S` (repo tree, same dcaf data as deployment):
  legacy request (byte-shape unchanged incl. no facets key); location
  filter (Kindergarten → ka-tp karlsruhe rows only); facets-only
  (portals bw 9,982/ka-tp 788/readi 540; own-dimension exclusion with
  locations=["karlsruhe"] active — all 8 locations listed, portals facet
  honoring the filter = ka-tp 788); package typeahead ("spielplatz" → ≤10
  entries, "" → []); malformed groups → 400 naming the field; related
  modes ×3 over three seeds (roles/similar ≥0.55 excluding
  dup-group/same-dataset rows, equivalents = bw copies first then title
  twins incl. cross-location Kommunalwahlen Bruchsal/Bretten); 404 on
  unknown id; 400 on seed-contradicting area filter. BC double-checked
  old-vs-new endpoint side-by-side: same rows/order/scores within
  embedding-endpoint noise (old-vs-old differs identically).
- [x] 8.2 End-to-end agent sanity in the dev app (DEVPROXY against the
  seeded dcaf): activate the karlsruhe location chip → ask for
  "Kindertagesstätten" in German → cards carry location + license meta
  and reply names the active scope; then one equivalents proposal
  ("vergleiche …") producing cards from ≥2 locations.
  Done in the owner's live session (2026-12-16, agent.log 16:51-16:59 +
  tmp screenshots 1-3): facet requests with active chips
  (locations=["karlsruhe"], groups=["educ"]) answer server-side, the
  assistant names the scope ("Suche ist auf Ort: Karlsruhe und Gruppe:
  Bildung eingeschränkt"); the pane renders portal/location/group chips
  with counts; the assistant calls find_related_datasets(equivalents,
  seed=ka-tp:freies-parken:...) live (agent.log 16:53:49, results=3) and
  the guided build reached the working chart pipeline.

## Workflow follow-up

- Documentation consistency crosscheck per AGENTS.md before archiving
  (grep for stale search-contract claims: docs/agent-assistant.md,
  docs/phase-08-notes.md, README, agentSearch.php header comment newly
  describing the facet contract) — then archive the change.
- Corpus-sizings after the govdata drop (2026-12-15, 495k rows removed):
  keep govdata out of chip/facet examples and mockups; the main
  dataset-search spec scenario "Govdata-scale latency" and the
  "live since govdata 2026-12-15" code comments stay as historical
  references, flagged rather than rewritten.
