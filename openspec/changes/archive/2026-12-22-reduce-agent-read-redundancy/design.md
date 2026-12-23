# Design

## Context

A real deployment run (mistral-5-0-nano, 2026-12-22 11:41-11:50, city-total
task on an existing design) spent ~35 requests at 45-61k chars each and
ended at the budget with zero writes. Measured on the final wire (29
messages): `getCatalog` per-class detail 9x (selrows 3x byte-identical,
aggvalues 2x), `getState` 2x byte-identical 10,081-byte answers, a 5.2 kB
`getPreview` — 35.6 kB of the 46 kB content wire; system block 9.3 kB;
the 60000-char ceiling never trims at these levels, so every stale read
rides all later requests. Prompt layer: the two-tier anchor teaching
("fetch the classid contract BEFORE configuring that class") plus an
interleaving pattern that defeats the sequential repeat-guard
(getCatalog calls between getState calls reset the consecutive-match).
Interfaces touched: `src/services/agent.ts` (native tool path
`repeatGuard`, `runLoop` counters, `buildWire` trim), `agentTools.ts`
(`getCatalog` execute), `WorkFlow.vue` `designOps` sink `getState()`,
`src/assets/agent/prompts.en.json` (`texts.catalogAnchor`, config,
refusal templates), `prompts.de.json` (user-facing untouched).

## Goals / Non-Goals

**Goals:**
- Stop the re-read loops with harness-side budgets + cached answers
  (honest, actionable refusals — no silent lies).
- Slim the model-facing getState answer (count-bounded still).
- Make history eviction actually happen in read-heavy runs (tighter
  ceiling + window).

**Non-Goals:**
- No relay change, no new tools, no change to write gating or the plan
  executor, no user-facing de/strings change (model-facing only).
- No char-level truncation of any tool answer (existing contract).

## Decisions

1. **Cached per-class contracts** — `agentTools` keeps a per-run
   `Map<classid, fn-text>`; a repeated `getCatalog {classid}` ANSWERS the
   refusal template (`contractReady` in prompts.en) naming the class and
   pointing at the existing history entry instead of re-answering. The
   cache resets on agent `reset()` only (a NEW run may legitimately
   re-fetch after history eviction dropped the entry).
2. **Unchanged-design read budget** — a run-scoped counter
   (`unchangedReads`, config `maxUnchangedReads` default 4) increments on
   every executed `getState`/`getPreview`; a WRITE (any successful write
   tool) resets it. Beyond the budget the execute path answers the
   `storeUnchanged` skip template. Implementation sits NEXT to the
   existing repeatGuard (which keeps the identical-signature case); the
   two handle different sequences (interleaved vs identical).
3. **getState slimming** — `designOps.getState()` keeps the store-shaped
   data for the app, but the AGENT answer is shaped in the tool result
   path: drop `sigs` + `specs` when empty, drop per-option `label`/
   `type`, drop the journal field ENTIRELY (7. — the journal stays the
   app history). Realized as a `getStateForModel()` helper in the
   agentTools execute (the WorkFlow sink stays full for the pane).
4. **Budget tightening** — prompts `config`: `maxChars` 60000 -> 45000,
   `historyTurns` 12 -> 8 (window 20 messages); with a 9.3k system block
   the trim loop stays active at ~35k content wires — stale reads fall
   out of the window instead of riding forever.
5. **Teaching alignment** — anchor header + `contractReady`/`storeUnchanged`
   templates share one wording family; the catalog tool description adds
   "ONCE per class per run".
6. **Harness-refreshed state on design deltas** (owner requirement
   2026-12-22: "prior to each planning session current flow state should
   be requested; user modifications are async") — the anchor re-states
   ids/edges every turn, but option currents arrive only when the model
   CALLS getState, and a stale getState in history can mislead it. The
   run loop keeps `designFingerprint(useDesignOps().getState())` after
   each turn; on a delta — user canvas edit (journal length/actor or
   fingerprint drift) OR agent write — the NEXT wire gains ONE hidden
   context message with the slim state snapshot (1.4 shape), and the
   unchanged-read budget resets. This extends the existing
   `statusDirty`/journal-length detection (which today only feeds the
   relay debug log).
7. **Journal + revertDesign out of the model surface** (owner decision
   2026-12-22: "the user could delete things by his own or by precise
   specification; history handling is not mandatory") — the
   `revertDesign` tool disappears from the registry, the journal tail
   disappears from `getState` (0 entries) and the system prompt
   ("journal is session-scoped" line reworded); chat revert requests
   answer with plan-card removals or precise direct ops
   (removeNode/removeEdge by id/name; configureNode for option fixes).
   The journal itself remains an APP feature (toolbox undo, executor
   journal+undo, single change journal) — untouched.

## Risks / Trade-offs

- ["revert everything" chat requests lose the one-tool revert] -> the
  model answers with a removal plan card (one removeNode step per node)
  or the user presses the toolbar undo; both were already possible, and
  precise specification removes the step-count ambiguity.

- [Cached refusal blocks a LEGITIMATE re-fetch after history eviction]
  -> cache resets only on `reset()`; window 20 keeps recent answers in
  history, and the refusal text says where the contract lives.
- [Slim getState loses the option display labels] -> the model never
  used them (ids/currents drive configureNode); the popover keeps its
  own source.
- [A hidden state snapshot per delta could grow the wire on rapid user
  edits] -> ONE snapshot per turn maximum (the fingerprint is captured
  per wire build), slim shape ~2-3k for realistic designs, and it
  REPLACES the stale read in eviction order.
- [Tighter ceiling could trim a plan card mid-review] -> cards/plans are
  assistant messages inside the newest window; 45000 still leaves ~35k
  history past the 9.3k system block.
- [nano ignores refusals and loops anyway] -> the unchanged-read budget
  plus the existing consecutive-error stop end the run honestly; budget
  exhausted runs report the achieved state.

## Migration Plan

Single frontend branch; gates (vue-tsc, vitest full suite, story CDP
smoke) plus a nano live-session re-run of the same city-total task as
the pre/post evidence (token + request count comparison). Rollback =
revert branch (no relay/config.ini change; prompts config rides the
bundle).

## Open Questions

- Whether `maxUnchangedReads` should be 3 or 4: measured loops show 2
  identical + interleaved fetches; 4 is the proposed default (3 refused
  rounds already end the run later anyway via budget/step caps) — can be
  tuned without spec change (count-based contract, not the number).
