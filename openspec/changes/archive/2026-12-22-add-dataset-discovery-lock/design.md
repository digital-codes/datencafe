# Design

## Context

The discovery phase has no memory of its own success: `search_datasets`
and `get_dataset` are free reads (plan-gated writes do not constrain
them), the plan-coverage harness (fix-dataset-coverage-gaps) keeps only
a soft `coverage` pin merged from the LATEST get_dataset answer
(`agent.ts` $state.coverage/mergeDatasetCoverage, intent-gated
`coverageIntent` = /(^|\W)(alle|all)\W/i on the user text, 2 re-plan
nudges, deterministic enumeration fallback), and every run re-arms it
empty. The school run (2026-12-22) showed the consequence: after the
user answered the scoping question the model spent its next iteration
on refused peek salvos, a redundant `search_datasets` ("nur
Schulstandorte") and a fresh `get_dataset` — 45k chars before any plan
card. Interfaces in play: `agent.ts` run loop (executeTool call sites,
coverage lines ~815/1503, plan gate ~1788), `agentTools.ts`
search_datasets/get_dataset executes, `AgentPane.vue` plan-card chip
plumbing (executePlanCard), pane-session reset (`resetAgentPane` in
WorkFlow.vue), prompts.en.json (stages.search/plan, texts, tool
descriptions). The spec delta is ADDED-only so the freshly synced
"Small-model run discipline" / "Bounded context and budget" /
"Interactive build flow" requirements stay untouched.

## Goals / Non-Goals

**Goals:**
- The accepted search result becomes a HARNESS contract: no redundant
  discovery queries after the user accepted; discovery cost goes to
  zero while locked.
- The user stays in control: selection card to accept, discard control
  and chat phrases to drop/replace the lock.
- One iteration = one stage: the model stops re-deriving discovery,
  schemas and plan in the same turn; staging enforced by prompt
  teaching + the refusal family, not by new state machines.
- The coverage gate binds to the locked urls so full-set builds stay
  zero-gap without depending on a fresh detail call.

**Non-Goals:**
- No auto-selection heuristics (the model ranks, the user confirms);
  no relay/php changes; no new tool names; no write-gate or executor
  semantic changes; no changes to `searchFilters` chips (scope/db-portal
  facets are orthogonal); no fix for the stale `planReminder` legacy
  schema (todo 28a, separate); no peek budgeting beyond the existing
  salvo/read-budget refusals.

## Decisions

1. **Selection card = a new message payload, not a plan card** — the
   strict response envelope gains an OPTIONAL `selection` field
   (`{"reply","selection":{"id","portal","title","resources":[{title,
   format,url}]}}`), parsed by the existing fence-tolerant envelope
   path and rendered by AgentPane as its own card type with the lock
   chip + "anderen Datensatz suchen" hint. Rationale: plan cards carry
   the write gate (pendingPlan flips blocked writes); locking is
   discovery-only and must NOT gate writes. A separate payload keeps
   the write policy intact.
2. **Lock state in the agent store** — `datasetLock: { id, portal,
   title, urls, dist, envelope } | null` next to `coverage`. The lock
   chip calls `lockDataset(message.selection)`; `reset()`/pane-session
   reset (clearFlow/initFlow via the existing agent reset path) clears
   it. Keep ONE source of truth: while a lock exists the plan-coverage
   gate reads the LOCK urls (the old `coverage` merge stays for
   unlocked runs); stage texts and refusals read the same field.
3. **Refusal family extends, call sites stay one** — the
   `search_datasets` execute checks the lock; without a user search
   instruction in the newest user text (deterministic regex, de/en:
   "suche neu|anderen datensatz|neue suche|anderes daten-set|search
   again|different dataset|new search") it returns the
   `discoveryLocked` note (counts as a normal refusal, no upstream
   query, no budget burn). A user-instructed re-search makes the
   HARNESS unlock at run start (before the first model turn) so the
   search executes without a refusal round-trip. This mirrors the
   deterministic read-guard idiom.
4. **get_dataset cache-serve** — at lock time the harness stores the
   detail envelope text; while locked, `get_dataset` with the locked
   id answers from that stored envelope (same shape, `fromCache:true`
   marker) instead of re-querying. Eviction-proof: the cache lives in
   the store (not history), so the contract survives wire trims —
   this also avoids the contract-cache-vs-window deadlock pattern from
   todo 28c for the discovery contract.
5. **Coverage binding** — when `datasetLock` exists, the plan gate's
   reference urls = locked urls; the "alle" intent gate and the 2-nudge
   + enumeration behavior stay as specced. Non-intent runs keep
   building subsets (the user narrows by chat; the pane lock row is
   informational, not a filter).
6. **Staging teaching** — stages.search: after ONE search + detail,
   present the selection envelope and END the turn (schema-hunting in
   the same turn is refused by the existing salvo/read budget anyway);
   stages.plan: plan against the locked resources only. Tool
   descriptions of search_datasets/get_dataset gain the
   half-sentence. No new refusal keys beyond `discoveryLocked`.

## Risks / Trade-offs

- [Another card before the build may feel slower] -> the card replaces
  the re-discovery round-trips already happening (one stage instead of
  a search loop); the owner explicitly wants the accept step.
- [The model could present a selection card for a dataset the user
  already rejected] -> the refusal note names the current lock; the
  user discards/replaces with one chip; no silent unlocking.
- [Cache-serve could mask an upstream dataset change] -> acceptable
  within a pane session (same teaching window); the discard control
  re-fetches fresh on the next lock.
- [Regex unlock detection can miss phrasings] -> the card seed + pane
  discard are the primary paths; chat phrases are the fallback; a
  refusal text always tells the model the lock stands (honest, not a
  silent drop).
- [Lock + subset builds] -> coverage only fires on "alle" intent; the
  lock never blocks builds, only discovery.

## Migration Plan

Single frontend branch; gates (vue-tsc, vitest full suite) + a live
school-goal replay (dev server + mistral relay) as evidence: the
run after "alle, ... Pyramide" must show ZERO further search_datasets
queries while locked and the build on locked urls. Rollback = revert
branch (no relay/config change; prompts ride the bundle).

## Open Questions

- Whether the selection card should ALSO appear when the model turns a
  single search result into ONE loader (trivial one-file loads) —
  proposed: yes for consistency (cheap card, keeps the contract one
  mechanism); can be tuned later without spec change (the card is the
  acceptance surface, not a cocere).
