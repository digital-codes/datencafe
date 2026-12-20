# Tasks: add-deterministic-plan-execution

Gates: `npx vue-tsc --noEmit` + `npx vitest run` green; live CDP smoke:
a structured plan card renders from tool+arguments, the try chip builds
the flow without a model call, corrections route back into a model run.

## 1. Plan parsing + validation (datencafe, `src/services/agent.ts`)

- [x] 1.1 `src/services/agent.ts`: parse the presented plan card into
  `{ n, tool, arguments, detail? }[]` (tool ∈ addNode/configureNode/
  connectNode) and reject prose-only steps at parse time
- [x] 1.2 `src/services/agent.ts`: validate the whole plan BEFORE the
  first write — classnames against `nodeTypes.json`, `connectNode` ports
  against the class port map, `configureNode` target ids created by
  earlier steps, required arguments non-empty; failures name the step
- [x] 1.3 `src/services/agent.ts`: `executePlan()` — run the validated
  steps through `executeTool` (same tool context, journal + undo per
  write), stop at the first failure, compose ONE summary message from
  the step results; no model call, no discovery call during execution

## 2. Chip wiring + card rendering (datencafe)

- [x] 2.1 `src/components/agent/AgentPane.vue`: plan-card chips call the
  executor path (both chips, same mechanics — the try flag stays the
  intent marker); plan steps render from tool + arguments
- [x] 2.2 `src/services/agent.ts`: the planning run ends after the card
  (no build turns); the `.stages.build` teaching is retired

## 3. Prompts (datencafe)

- [x] 3.1 `src/assets/agent/prompts.en.json` + `prompts.de.json`:
  `stages.plan` re-taught with the structured step schema (one tool call
  per step, schema-shaped arguments, small worked example pair) and the
  reviewer expectation; build-stage text removed from use

## 4. Tests (datencafe)

- [x] 4.1 `tests/planExecutor.test.ts` (new): parser units (prose-only
  step refused, arguments kept), validator units (unknown class, port
  mismatch, dangling configure target — each naming the step), executor
  e2e through `executeTool` (two loaders + configure + connect:
  journal/undo intact, summary composed, no model interaction)
- [x] 4.2 `tests/agentPrompts.test.ts` + `tests/agentLoop.test.ts`:
  update the plan-schema pins; the build-stage loop tests shift to the
  correction semantics

## 5. Docs + spec sync (datencafe)

- [x] 5.1 `docs/agent-assistant.md`: interaction pattern — plan card =
  validated tool-call steps, chips -> deterministic executor, canvas
  review, corrections in chat; `README.md` agent sentence updated
- [x] 5.2 Apply the agent-assistant deltas onto the main spec;
  `openspec validate` clean; `docs/todo.md` DONE record + mark todo
  item 26 (`enforce-build-stage-plan`) superseded by this change

## 6. Verification (datencafe)

- [x] 6.1 Full gates: `npx vue-tsc --noEmit`, `npx vitest run` green
- [x] 6.2 Live CDP smoke (dev :4601, story-style): a structured plan
  card renders its steps from tool+arguments; the chip builds the flow
  (loads -> connect -> configured) with NO relay calls during execution
  (network trace empty of model turns); corrections after review reach
  the next model run with the flow state
