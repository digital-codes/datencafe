# Tasks: agent-pane-reset-scope-chips

Gates: `npx vue-tsc --noEmit` + `npx vitest run` green; live CDP smoke of
the chip row + reset paths on the deployed dev server as the established
pane-verification route.

## 1. Filter store (datencafe, `src/services/searchFilters.ts`)

- [x] 1.1 `src/services/searchFilters.ts`: add `scope: "db" | "govdata" |
  "genesis"` (default `"db"`) with `setScope()`; replace the `live`
  boolean semantics (derived map: govdata -> live true, genesis ->
  portal "genesis") without breaking `mergeChipFilters` consumers; add
  `structured: boolean` (default false) with `setStructured()`
- [x] 1.2 `src/services/searchFilters.ts`: export the shared
  `STRUCTURED_FORMATS = ["csv", "json", "geojson", "xlsx"]` constant
  (single source of truth for loader-backed kinds); `active()` surfaces
  the scope + structured fields; `clear()` returns all to defaults
- [x] 1.3 `tests/searchFilters.test.ts` (new): pin scope mapping, active()
  payload, structured defaults + clear(); no import cycle (standalone
  module import only)

## 2. Search merge (datencafe, `src/services/agentTools.ts`)

- [x] 2.1 `src/services/agentTools.ts`: map the structured chip per scope
  in `mergeChipFilters` consumers — govdata: OR-union the res_format
  EU-authority URIs of `STRUCTURED_FORMATS` into the fq alongside any
  explicit formats; db: post-filter rows by mimetype matching
  (lowercase, token inclusion); genesis: no filtering (chip no-effect)
- [x] 2.2 `src/services/agent.ts` (+ prompt state anchor): state the
  active scope and structured filter in the one bounded context line
  the model sees per search
- [x] 2.3 `tests/` (genesisLiveSearch + facets/filters suites): update
  chip-payload assertions; add cases for the structured mapping per
  scope incl. genesis no-effect and db mimetype narrowing

## 3. Pane chip rows (datencafe, `src/components/agent/AgentPane.vue`)

- [x] 3.1 `src/components/agent/AgentPane.vue`: replace the live toggle +
  live format + live org rows with one scope row — kategorie chips
  "Portal (aus Datenbank)" / "GovData (live)" / "Genesis" (single-select,
  db default) + the structured chip ("nur strukturierte Daten" vs
  "alle", genesis tooltip no-effect note) + the reset chip; drop the DB
  portal facet row; keep location/group rows untouched
- [x] 3.2 `src/locales de/en`: new keys `searchFilters.scopeDb/
  scopeGovdata/scopeGenesis/structured/structuredHint` (and dataset card
  wording stays); remove-unused facet keys from the locale files only if
  nothing else references them
- [x] 3.3 `tests/agentPane`-equivalent suites: chip-row assertions updated
  (no facet/portal/format rows, 4-chip scope row present)

## 4. Pane reset hooks (datencafe, `src/components/WorkFlow.vue`)

- [x] 4.1 `src/components/WorkFlow.vue`: in `clearFlow()` abort an
  in-flight agent run (stop semantics) then reset the agent store
  (messages/plan/write gate) and `searchFilters.clear()`; keep
  `userStore.resetAgentTasks()` and the journal path as-is
- [x] 4.2 `src/components/WorkFlow.vue`: call the same reset on the JSON
  design import path (`initFlow` success) and the failed-import fallback
  (already via clearFlow) — story start rides clearFlow + initFlow
- [x] 4.3 `tests/agentReset.test.ts` (new): store-level pin — running run
  aborted, messages/plan/trace emptied, filters default, `greeted`
  restarts; agent-driven write does NOT reset (drive an addNode action
  and assert messages persist)

## 5. Verification (datencafe)

- [x] 5.1 Full gates: `npx vue-tsc --noEmit`, `npx vitest run` green
- [x] 5.2 Live CDP smoke (php -S :9000 deployment): chip row renders 3
  scope chips + structured chip + reset chip at ≤ 2 rows; Genesis scope
  chip routes a search to destatis (trace chip + genesis-live rows);
  GovData scope runs the live fq with structured union; wastebin clear +
  JSON import each reset the conversation (empty list + fresh greeting);
  in-flight run abort does not throw

## 6. Docs + spec sync (datencafe)

- [x] 6.1 `docs/agent-assistant.md`: agent-pane section — session
  lifecycle (design replacement resets the conversation), new chip row
  composition, structured kinds (loader-backed constant, WFS future)
- [x] 6.2 `README.md`: agent pane sentence gets the scope chips + reset
  behaviour
- [x] 6.3 Apply the deltas onto `openspec/specs/agent-assistant/spec.md`
  (MODIFIED "Filter chips in the agent pane", ADDED session lifecycle)
  and `openspec/specs/dataset-search/spec.md` (ADDED structured chip);
  `openspec validate` clean; `docs/todo.md` DONE record with smoke
  evidence
