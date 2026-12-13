# Tasks

## 1. Harness scaffold (datencafe: `tests/agentModelSession.test.ts`)

- [x] 1.1 Build the fixture seam in `tests/agentModelSession.test.ts`: reuse the stateful fake workspace + greeting/token setup shape from `tests/agentSession.test.ts`, add the relay-mimicking `fetch` stub (forwards `*/php/agentChat.php` calls to the env endpoint with bearer + one bounded wrapped-failure retry; routes fixture CSV/portal URLs) — verify: `npx vitest run tests/agentModelSession.test.ts` compiles and skips cleanly with no env (offline default)
- [x] 1.2 Add env-driven discovery + a visibility report test (model, toolSupport `native|text|unsupported`) mirroring `tests/realProvider.test.ts` probe logic — verify: the visibility test logs the found state when an endpoint is configured and all tests skip otherwise
- [x] 1.3 Implement the staged conversation test: greet + catalog anchor → peek (fixture CSV) → plan card (fence-tolerant) → typed "ok" inert → chip click → multi-round build against the fake workspace, with outcome-level asserts (pendingPlan/chip gating, result topology, no junk in history, unique ids/labels) — verify: green against a hosted model via `AGENT_API_BASE`/`AGENT_API_KEY`/`AGENT_TEST_MODEL` (record command + result, tee log retained)

## 2. Real-model records (datencafe: project root, `/tmp/opencode/` logs)

- [x] 2.1 Record the hosted-model run (`npx vitest run tests/agentModelSession.test.ts` with hosted env; `tee /tmp/opencode/vitest-last.log`) — verify: honest record per the testing protocol (command, scoped files, result, failures named from the log before any commit)
- [x] 2.2 Record the local Ollama run (same command, `AGENT_API_BASE=http://127.0.0.1:11434`) — verify: honest record incl. intermittent-failure note if any
- [x] 2.3 Log-only drift probe (no asserts): one query that tempts stage-skip (direct build ask) and one recipe trigger (`datainfo`) — verify: transcript observations captured in the record for the tuning pass

## 3. Tuning pass (datencafe: `src/assets/agent/prompts.{de,en}.json`, `src/services/agent.ts`)

- [x] 3.1 Prompt fixes grounded in records (plan-card envelope wording, stage "wait for user pick" discipline, choice-card/recipe framing) in `src/assets/agent/prompts.de.json` + `prompts.en.json` only — verify: `npx vitest run tests/agentPrompts.test.ts` green (locale contract, no code-embedded prompts)
- [x] 3.2 Mechanism fixes in `src/services/agent.ts` only if records demand them; each fix pinned as a replay step in `tests/agentSession.test.ts` or `tests/agentLoop.test.ts` (incident-to-test discipline) — verify: the new pins pass offline and old suite files stay green
- [x] 3.3 Re-run the harness after each fix (hosted first, then local) and update the tests section of `docs/agent-assistant.md` with the harness usage lines — verify: updated records with `tee` logs; doc commands run as written

## 4. General peek preview (datencafe: `src/components/WorkFlow.vue`, `src/components/popovers/`, `src/locales/`)

- [x] 4.1 Edge-data read seam: resolve an edge's previewable data as its source node's provider item in `src/components/WorkFlow.vue` (reuse `getPreview`; bounded <=5 rows + header) and export the small formatter used by both popovers — verify: helper covered by a unit check in `tests/edgePeek.test.ts` (columns taken from data, empty-data case)
- [x] 4.2 Peek button in the edge popover (`onEdgeHold`, `src/components/WorkFlow.vue` ~line 325): new option "peek" opening the tabular preview dialog — verify: pinned test in `tests/edgePeek.test.ts` (option appears, dialog shows edge's carried data, `flow.ctx.peek` label used)
- [x] 4.3 Peek button in the node popover for source nodes (`src/components/WorkFlow.vue` node options builder ~line 285): same dialog for the node's own stored data — verify: pinned test in `tests/edgePeek.test.ts`
- [x] 4.4 Tabular preview dialog component + i18n: `src/components/popovers/PeekDialog.vue` (Vuestic modal/table) + `flow.ctx.peek` keys in `src/locales/de.json`/`en.json` — verify: `npm run typecheck` clean, de/en keys present in both locale files
- [x] 4.5 Journal/read-only discipline: peek records nothing (`useJournal` untouched) even after writes — verify: assertion added to `tests/edgePeek.test.ts`

## 5. Edge label numbering (datencafe: `src/services/pipelineGraph.ts`, `src/components/WorkFlow.vue`)

- [x] 5.1 Numbering helper: extract the label allocation into a pure `nextEdgeLabel` in `src/services/pipelineGraph.ts` (running edge count from the live edge list, port suffix, unchanged `.k` collision rule; `edgeTypeString` stays as the import fallback) and use it in `wireEdge` (`src/components/WorkFlow.vue` ~line 362) — verify: unit tests in `tests/pipelineGraph.test.ts` assert e1-A, then e2-B on the next connect, collision → suffix, fallback unchanged
- [x] 5.2 Journal parity: `recordConnect` (`src/components/WorkFlow.vue` ~line 399) records the actual unique label instead of the recomputed base — verify: pinned assertion in `tests/journal.test.ts` (connect entry label == canvas edge label)

## 6. Spec sync + full suite (datencafe: `openspec/changes/agent-smallmodel-tuning/`, repo root)

- [x] 6.1 Reconcile the delta specs (`specs/agent-assistant/spec.md`, `specs/node-graph-editor/spec.md`) with what the implementation actually changed (any behavior-level adjustment becomes a delta edit, not just docs) — verify: `openspec validate agent-smallmodel-tuning` reports 0 errors
- [x] 6.2 Full offline suite + typecheck (`npx vitest run --exclude tests/realProvider.test.ts --exclude tests/agentModelSession.test.ts` pipe tee + `npm run typecheck`) — verify: all green with the retained log referenced in the record

## Workflow follow-up

- Archive the change after owner review: `openspec validate agent-smallmodel-tuning && openspec archive agent-smallmodel-tuning --yes` (merges the deltas into `openspec/specs/agent-assistant/spec.md` and `openspec/specs/node-graph-editor/spec.md`).
- Verify the archived result: `openspec validate --all`, then note the change in the next hand-over doc.
