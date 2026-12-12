# Design

## Context

The journal already has a full undo engine (`journal.ts`): reverse-order
pops, per-kind inverses, offline snapshots, `undoSteps(steps)` for
multi-step reversal, `undo` entries appended as non-undoable markers. The
agent pane's undo button is the only caller (`AgentPane.vue:94`). The
tool layer (`agentTools.ts`) gates writes through `ctx.writeAllowed` and
returns `{ok, result|error}` outcomes that map to trace chips and tool
messages; the chat loop counts consecutive tool failures and re-sends
fresh system state each round (state anchor).

## Goals / Non-Goals

**Goals:**
- Chat-driven revert with the same trust/observability contract as every
  other write tool.
- Honest bounded behavior: report labels+actors actually undone; refuse
  without lying when the journal is empty or drifted.

**Non-Goals:**
- Journal persistence across reloads; selective/if-this-then-that
  reverts; undo of positions (already excluded); a general message-parsing
  layer — the MODEL decides how many steps to revert and which user phrase
  maps to it (prompt grounding, small-model friendly, no regex parser).

## Decisions

### D1 — One write tool `revertDesign`, not an undo tool per kind
Schema `{ steps?: number }` (default 1). The implementation calls
`journal.undoSteps(min(max(1, steps), undoableTip), "agent")`, i.e. it
REUSES the executor path identical to the pane button, records `undo`
entries, and returns `{ undone: [{label, actor, kind}], refused?: reason }`.
*Alternative:* a `revertAll` boolean flag — rejected: the model cannot
know how many entries exist without counting; a large `steps` clamps
naturally, so "revert all" is just a big number, no new semantics.

### D2 — Gate it as a write, trace it like a write
Add `revertDesign` to the `WRITE_TOOLS` set in `agent.ts` (so `statusDirty`
flips for the next wire/`[DEBUG]` dump) and mark `write: true` in the
registry (plan-presentation gate applies). Trace chips show
`revertDesign — undone: <n>` via the existing outcome mapping. The undo
button keeps recording actor "user"; the tool records "agent" — the
journal distinction stays exact.

### D3 — Prompt grounding (de/en) instead of phrase parsing
`tools.revertDesign` one-liner + a review-stage sentence: after a build,
mention that "verwerfe den letzten Schritt / alles" executes now; never
simulate a rollback by re-adding nodes. *Alternative:* intercept user
messages client-side — rejected: duplicates the model's language
understanding, adds a parser, and small models phrase things too
variably.

### D4 — Refusals live in the result, not as thrown errors
Empty journal / precondition drift are normal outcomes
(`{undone: [], refused: "nothing to undo"}`), so the chat loop does not
burn consecutive-error budget on a benign revert miss; only executor
exceptions (missing executor) propagate as tool errors.

## Risks / Trade-offs

- [Small model over-reverts] → default steps=1; prompts teach asking the
  user before reverting "everything"; the journal tail in `getState` lets
  the model see entry labels before choosing a count.
- [Revert of agent + user entries mixed] → identical to the pane button
  (spec "undo by step (regardless of actor)"); labels carry the actor.
- [Executor refusal mid-way] → `undoSteps` stops at the first refusal and
  reports the partial list — surfaced verbatim.

## Migration Plan

Additive: new tool + prompts; registry count in docs updated
(12 → 13 tools). Rollback = remove the tool entry; journal untouched.

## Open Questions

None — behavior is pinned by the existing journal engine and tests.
