# Tasks

## 1. Harness: read budgets + cached contracts

- [x] 1.1 `prompts.en.json` config: `maxChars` 60000 -> 45000,
  `historyTurns` 12 -> 8, add `maxUnchangedReads` (4); add texts
  `contractReady` ("The '<class>' contract is already in the history —
  use it; re-calls are refused") and `storeUnchanged` ("The design is
  unchanged since the last read — read the existing state or act on it")
  as refusal templates; anchor header sentence gains "ONCE per class per
  run".
- [x] 1.2 `agentTools.ts`: per-run cache in the getCatalog execute
  (module-scoped Map reset by a `resetReadBudget()` exported to the
  loop); a repeated classid answers `texts.contractReady` (short, not
  the fn body). The tool description gains the once-per-class sentence.
- [x] 1.3 `agent.ts` run loop: run-scoped `unchangedReads` counter —
  executed getState/getPreview increment; ANY successful write resets;
  beyond `maxUnchangedReads` the execute path answers `texts.storeUnchanged`
  with a turn-cap trace chip; reset() and run start clear the counter +
  cache. Non-identical interleaved sequences (different classids, mixed
  tools) no longer defeat the refusal (the counter, not the signature,
  is the guard).
- [x] 1.4 `getStateForModel()` shaping in the agentTools getState execute:
  drop `sigs`/`specs` when empty, drop per-option `label`/`type`, journal
  tail 3 entries; every option id + current value retained (complete
  entries, no mid-text cut).

## 1b. Model-surface retirement: revertDesign + journal

- [x] 1.5 Remove `revertDesign` from the tool registry (15 tools),
  WRITE_TOOLS trace labels and the plan-executor tests; the journal
  itself stays the app history (toolbox undo, executor journal+undo).
- [x] 1.6 `getState` answer drops the journal field entirely; prompts:
  remove the revertDesign description + traceLabel, reword the system
  prompt journal line ("app persists nothing across reloads" stays),
  reword user-facing stop/error notes that point to journal undo to
  point at the toolbar undo instead; chat requests like "verwerfe den
  letzten Schritt" ride precise removal instructions (removeNode by
  id/name) — the plan-stage teaching gains that wording.

## 1c. Harness-aware state refresh on design deltas

- [x] 1.7 Fingerprint-extended delta detection in the run loop: keep
  `designFingerprint(useDesignOps().getState())` after every turn; a
  delta (journal length/actor change or fingerprint drift from user
  canvas edits AND agent writes) injects ONE hidden context message
  with the slim state snapshot into the next wire and resets the
  unchanged-read counter.
- [x] 1.8 The delta snapshot reuses 1.4's `getStateForModel()` (same
  slim shape, count-bounded); the state anchor stays (ids/edges) and the
  snapshot adds option currents.

- [x] 1.9 pgCorpusLib `urlDeclaredMime()`: derivable mimetype from the URL
  query (`f=geojson`, `format=csv`, `outputFormat=...`) — used by
  normalizeRow as the third fallback (file ext -> url ext -> declared).
- [x] 1.10 `tools/pgMimetypesFromUrl.php`: backfills mtime-empty Dataset
  mimetypes from the URLs (dry mode) — RUN against the deployment DB:
  453 rows updated (geojson 268, geopackage 80, shapezip 69, csv 34,
  json 2); the karlsruhe POI-Schulen rows now carry `geojson` (they pass
  the structured narrowing).
- [x] 1.11 Structured-narrowing honesty in agentTools: when the chip
  narrows rows to ZERO while the backend had rows, the tool result
  carries `structuredDropped` + `structuredEcho` naming the chip and the
  count (no silent []).
- [x] 1.12 facets-overview on empty queries: `agentSearch.php` treats
  `facets=1` + empty query as a facets-only request (facet counts are
  query-independent) — the explorative overview works again.

## 2. Context budget tightening

- [x] 2.1 `prompts.en.json` maxChars 45000 + historyTurns 8 flow through
  `buildWire` (existing trim loop + trimmedHistory window) — verify with
  a 30-message read-heavy mock that stale getCatalog/getState payloads
  actually evict while the newest state read survives.

## 3. Tests

- [x] 3.1 New `tests/readRedundancy.test.ts`: repeated identical
  classid -> contractReady refusal (cache hit), interleave-still-refused
  (counter), budget refusal after 4 unchanged reads, write resets the
  counter, slim state shape (no empty sigs/specs/labels, journal tail 3),
  eviction test from 2.1.
- [x] 3.2 Update pins: agentPrompts (new keys/config values),
  agentSession/agentLoop wire expectations (anchor + refusals),
  agentModelSession stub unaffected.
- [x] 3.3 Gates: vue-tsc clean; vitest full suite green; CDP story smoke
  22/22 still passing.
- [x] 3.4 Evidence note (live re-run pending the frontend deploy): the
  BEFORE numbers are the 2026-12-22 11:41 session (35 requests, 45-61k
  chars, zero writes, measured above); the AFTER behaviour is pinned by
  tests/readRedundancy.test.ts (budget refusal at 4 unchanged reads,
  contract cache, slim state, eviction at 45000) — record the live
  post-deploy request/token comparison in docs/agent-assistant.md at
  the next deployment session.

## 4. Docs + handoff

- [x] 4.1 docs/agent-assistant.md: run-discipline section gains the
  store-read budget + contract-cache contract + state refresh on
  deltas; context section notes the 45000/8 budget; tool reference
  (docs/agent-tools.md) marks revertDesign RETIRED from the model
  surface (15 tools) and notes the cached getCatalog + slim
  journal-free getState entries.
- [ ] 4.2 docs/todo.md record; spec sync (agent-assistant "Small-model
  run discipline" + "Bounded context and budget" MODIFIED) before
  archive; docs crosscheck (no stale 60000/12-budget claims).
