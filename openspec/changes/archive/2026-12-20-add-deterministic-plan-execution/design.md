# Design

## Context

- Today's plan card is prose: `stages.plan` teaches
  `{ reply, plan: [{ n, action, detail }] }` where `detail` is human
  text ("loadcsv with url = <the URL>"). The "build" is the model
  re-issuing addNode/configureNode/connectNode one turn at a time under
  `.stages.build` teaching — the three live pyramid runs show that loop
  does not converge (no writes, re-search, stalls).
- Every fact the builder needs is already on the wire as tool results:
  search rows (url, dataset id, mimetype), `get_dataset` previews
  (columns), `getState` (design), and the plan card. `executeTool`
  already carries the full validation/journal/undo contract for
  `addNode`, `configureNode`, `connectNode` — the executor is a loop
  over those calls.
- Chip plumbing from add-try-plan-and-loader-label: both chips flip the
  same `planApproved` gate (try flag = intent marker) — the executor
  binds there.

## Goals / Non-Goals

- Goals: the model plans, TypeScript builds; per-step observable trace +
  journal; deterministic pre-write validation; corrections as normal
  model runs reading the flow state.
- Non-Goals: deferred/later-configured values become model-proposed
  (users keep setting data-dependent options via popovers); plan
  diffing/replanning on the wire; auto-rollback on failure; loop-guard
  rework (the build loop disappears, its guards age out with it).

## Decisions

1. **Steps = single write-tool calls.** `plan[i] = { n, tool, arguments,
   detail? }`, tool ∈ {addNode, configureNode, connectNode}; the
   executor executes them through `executeTool` with the same context
   the loop uses (actor "agent", approved writes). Rationale: one
   execution path, every check/journal exactly as today; no new tool
   semantics.
2. **Prose steps are invalid.** A step without schema-shaped arguments
   fails VALIDATION (pre-write) with the step number — the model is
   re-taught the schema via the refusal result (next run re-plans).
   Rationale: the whole point is machine-actionability; parsing prose
   re-opens the failure graveyard.
3. **Executor must complete the wire-without-model contract:** the
   planning run ends after the card (the loop stops — plan stage sets
   its own end); chip handlers call `executePlan()` synchronously (with
   the established per-call DelayTimer pacing preserved inside the tool
   implementations), then the harness appends the summary message … —
   one assistant message, composed from the step results (no model).
4. **Validation uses the same sources as the tools themselves:**
   classnames against `nodeTypes.json`, `connectNode` ports against the
   class port map, `configureNode` target ids against earlier steps'
   created nodes, required argument non-empty (loadcsv url etc.).
   Failures name the step.
5. **`.stages.build` retires; `.stages.plan` carries the new schema**
   (en+de, with a tiny example pair: addNode + connectNode steps and the
   note "every step = one tool call, arguments schema-shaped; deferred
   data-dependent options stay placeholder-free — configure only what
   the plan knows"). The write-policy text (no chat approvals; chips
   only) is unchanged.
6. **Correction loop unchanged on the model side**: user message → run
   reads `getState` (existing anchor) → answers with a correction card
   (chip → executor) or the single direct op. The write policy's
   single-op allowance still applies to trivial fixes.

## Migration Order

1. `agent.ts`: plan parser/validator + `executePlan` + chip wiring
   (replacing the approved-build run branch).
2. `prompts.en/de.json`: `stages.plan` schema re-teach, build stage
   text retired (key removed from use).
3. `AgentPane.vue`: card steps render from tool+arguments; chips call
   the executor path.
4. Tests: parser/validator units (invalid prose, bad refs, port
   mismatch), executor e2e through `executeTool` spans (two loaders →
   configure → connect → journal entries), chip wiring, prompts pins.
5. Specs: agent-assistant ADDED + MODIFIED above synced at archive
   (`enforce-build-stage-plan` superseded — todo item 26 updated).

Dependencies added/removed: none.

## Risks / Trade-offs

- Small models may struggle with schema-shaped arguments → mitigated by
  the pre-write validation result (deterministic repair context, no
  drift: the refusal names the step and the shape) and by few example
  steps in the plan teaching.
- Loops lose incremental narration between steps (the model's
  per-step commentary disappears) → the harness summary replaces it;
  trace chips per step keep the transparency.
- Deferred options (data-dependent role picks) are excluded from
  plans — same as today's reality, made explicit by validation.
