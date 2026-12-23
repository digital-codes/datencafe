# Tasks

## 1. Harness: lock state + refusals

- [x] 1.1 `agent.ts` store: `datasetLock` state ({id, portal, title,
  urls, dist, envelope} | null) + `lockDataset(selection)` /
  `unlockDataset()` actions; `reset()` (and the pane-session reset
  path it already serves) clears the lock; the lock chip click maps to
  `lockDataset` with the card's selection payload.
- [x] 1.2 Run-start unlock detection: before the first model turn of a
  run, match a deterministic re-search phrase (de/en regex on the
  newest user text) against the lock — user-instructed re-search
  clears the lock BEFORE any model turn (no refusal round-trip).
- [x] 1.3 `agentTools.ts` `search_datasets` execute: while a lock
  exists (one exception below), answer `texts.discoveryLocked` (names
  the locked title + unlock paths) WITHOUT querying the backend; the
  run-start-unlocked state (1.2) reaches the tool so the instructed
  search executes. Tool description gains the once-locked sentence.
- [x] 1.4 `agentTools.ts` `get_dataset`: while locked and the request
  targets the locked dataset id, serve the stored locked envelope with
  a `fromCache` marker (identical numeric-page lines, no backend
  call); a DIFFERENT dataset id still answers from the backend (the
  model may compare candidates only when unlocked — note this in the
  refusal text family, no silent branch).

## 2. Selection card + pane controls

- [x] 2.1 Envelope parse: accept an optional `selection` payload
  ({id, portal, title, resources:[{title, format, url}]}) in the
  fence-tolerant path — parsed selections are stored on the assistant
  message (`message.selection`) WITHOUT touching `pendingPlan`/the
  write gate.
- [x] 2.2 `AgentPane.vue`: render the selection card (title, portal,
  resource lines reusing `datasetResourceLines`) with the lock chip
  and "anderen Datensatz suchen" hint; on lock the card collapses to
  the locked row; de/en labels only user-facing.
- [x] 2.3 Locked-dataset row: compact pane row (title + resource
  count) with a discard control wired to `unlockDataset()`; the row
  clears with pane-session reset.

## 3. Coverage + staging teaching

- [x] 3.1 Plan-coverage gate binding: when `datasetLock` exists, the
  gate's reference urls come from the lock (missing-lines teaching and
  exhaustion texts sourced from the lock's dist lines; no fresh detail
  query); intent gate and nudge budget unchanged; unlocked runs keep
  the existing `coverage` merge path.
- [x] 3.2 Prompts (en): `stages.search` teaches search -> detail ->
  selection card -> END of turn; `stages.plan` teaches planning
  against the locked resources only; texts gain `discoveryLocked`
  (and de user-facing strings if the refusal is user-visible); the
  `get_dataset` tool description gains the cached-serve sentence.
- [x] 3.3 prompts.de.json: user-facing card labels + any visible notes
  only (model-facing texts stay en-only per the english-prompts rule).
- [x] 3.4 (ADDED DURING APPLY, live-replay finding): staging
  enforcement — prompt teaching alone did not stop nano from planning
  right after discovery (live: 38 discovery calls -> 35-step plan,
  no selection card). The loop hides such a premature plan card and
  re-asks ONCE per run with `texts.selectionRequired`
  (run-scoped `discoveryStaged` armed by any successful get_dataset,
  `stagingNudges` bound); the gate flips pendingPlan back off and the
  run continues into the selection card. Tests: discoveryLock.test.ts
  (9 cases incl. the enforcement round).

## 4. Tests

- [x] 4.1 New `tests/discoveryLock.test.ts`: lock refusal while
  locked (search_datasets without instruction: no upstream call,
  honest note), user-instructed re-search unlocks at run start,
  get_dataset cache-serve (same envelope lines + fromCache) for the
  locked id, backend answer for a foreign id while locked, discard
  clears the lock, reset clears the lock.
- [x] 4.2 New selection-card tests: envelope with `selection` parses
  + renders (message.selection present, no pendingPlan flip), lock
  chip stores the contract, subset plans pass the gate while
  "alle"-intent gapped plans get the locked-lines teaching (and the
  exhausted path ends honestly).
- [x] 4.3 Update pins: agentPrompts (new texts keys/config),
  agentSession/agentLoop wire expectations, coverage intent tests
  (locked run binding).

## 5. Gates + docs + handoff

- [x] 5.1 Gates: vue-tsc clean; vitest full suite green.
- [x] 5.2 docs/agent-assistant.md: run-discipline section gains the
  discovery-lock contract (card, lock effects, cached detail, subset
  rule); docs/agent-tools.md notes the search refusal + cached detail
  on the two tool entries.
- [x] 5.3 Live replay evidence (dev server + live mistral): rerun the
  school goal; record that the post-answer run carries ZERO further
  search_datasets queries while locked and the locked-urls build;
  note the observation in docs/agent-assistant.md and update
  docs/todo.md item 28 with the resolved points it can strike.
- [x] 5.4 docs/todo.md record; spec sync (agent-assistant ADDED
  "Dataset discovery lock") before archive; docs crosscheck (no stale
  "discovery stays free" claims in agent-assistant/agent-tools/
  README).
