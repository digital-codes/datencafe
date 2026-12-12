# Tasks

## 1. Revert tool (`src/services/agentTools.ts`, `src/services/agent.ts`)

- [ ] 1.1 Add the `revertDesign` write tool: schema `{steps?: number}`, executor calls `journal.undoSteps(clamped steps, "agent")`, returns `{undone: [{label, actor, kind}], refused?}` with empty-journal/precondition drift as plain outcomes (no thrown errors); verify `npx vitest run tests/agentTools.test.ts` with new cases passes
- [ ] 1.2 Register `revertDesign` in the `WRITE_TOOLS` set (statusDirty on outcome, plan-presentation gate) and assert gate + trace parity in tests (refusal text identical to other writes)

## 2. Prompt grounding (`src/assets/agent/prompts.de.json`, `prompts.en.json`)

- [ ] 2.1 Add `tools.revertDesign` one-liner (de/en) + review/build-stage sentence: chat phrases map to calls, never simulate rollback by re-adding nodes; big reverts ask the user first
- [ ] 2.2 Update the locale-shape regression test (every registered tool has a description; count now 13) — `npx vitest run tests/agentPrompts.test.ts tests/agentRecipes.test.ts` green

## 3. Journal integration check (`tests/journal.test.ts`)

- [ ] 3.1 Pin the multi-step path `undoSteps` uses: two entries stacked (agent addNode + user configure) both reversed in reverse order through the executor with actor "agent", `undo` entries appended and themselves not undoable — extends the existing executor stub suite; verify vitest green

## 4. Documentation and integration check (`docs`, bundle)

- [ ] 4.1 Update `docs/agent-assistant.md` (tool registry count 12 → 13, chat-revert paragraph in the loop section) and the phase-08 handover item (spec gap closed); verify the paths/commands named are correct
- [ ] 4.2 Run `npm test` and `npm run typecheck` in the repo root; rebuild the web bundle (`npm run build`) and refresh `datencafe-web-dist.zip`; verify both exit 0
