# Tasks

## 1. Fingerprint + pure guards

- [x] 1.1 Add `designFingerprint(state)` (pure, `src/services/designOps.ts`): sorted node `id|classname|id=current` list + sorted `from|to|port` edges; journal/specs excluded. Verify: unit test — stable on call order, changes on option current, topology and edge change.
- [x] 1.2 Add `progressGuard` pure function (beside `repeatGuard`): no-progress counting with reset-on-change, recursive-fingerprint (cycle) detection, refusal verdicts. Verify: unit tests for unchanged-write counting, cycle A→B→A, progress reset.

## 2. Loop wiring + config

- [x] 2.1 Wire the guard around write calls in `src/services/agent.ts` (dispatch + main loop paths, mirroring `repeatGuard`): refusal verdicts turn into the honest refusal trace, cycle into the graceful run stop; escalation text appended to no-progress results. Verify: extended `tests/agentLoop.test.ts` case — oscillating configureNode values get refused, and a same-value/N-cycle sequence stops the run.
- [x] 2.2 Add `maxNoProgressWrites` / `maxStateCycles` to `prompts.en.json` + `prompts.de.json` `config` with defaults 3/1; read with fallback in `agent.ts`. Verify: prompt-loading test sees the keys in both locales; removing keys keeps guards alive with defaults.

## 3. Docs + gate

- [x] 3.1 Update `docs/agent-assistant.md` run-discipline section (write-progress + oscillation guards, config keys, escalation texts) and `docs/todo.md`. Verify: wording matches `repeatGuard` tests.
- [x] 3.2 Full gate: `npx vue-tsc --noEmit`, `npx vitest run`. Verify: suite green, vue-tsc clean.
