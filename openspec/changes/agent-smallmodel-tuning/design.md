# Design: agent-smallmodel-tuning

## Context

Two harness halves already exist and this change joins them:

- `tests/realProvider.test.ts` — real OpenAI-compatible endpoints, env-only
  config (`AGENT_API_BASE`, `AGENT_API_KEY`, `AGENT_TEST_MODEL`),
  collection-time capability probe (`native` / `text` / `unsupported`),
  self-skipping when unreachable. It never runs the client loop: it checks
  wire shapes and one read-tool round trip.
- `tests/agentSession.test.ts` — the real `useAgent` run loop against a
  scripted *capable* model (stubbed `fetch`), with a stateful fake workspace
  (option merge, port occupancy, drop-on-empty renamecols) verifying the
  RESULT design of a staged build, tolerant of valid variants.

The loop's small-model compensations live in `src/services/agent.ts`
(salvo cap, repeat guard, consecutive-error stop, HTTP-200 failure-wrapper
pause, AbortController stop, `stripJsonFence`, 2-write policy,
`ADD_NODE_HINTS` recipe surfacing) with texts from
`src/assets/agent/prompts.{de,en}.json`. The phase-08 handover (items 9–25)
records each mechanism's origin incident; the spec lags them.

## Goals / Non-Goals

**Goals:**

- One harness: real loop + real model + fake workspace + stubbed portals,
  exercising the full staged flow end to end.
- One tuning pass (prompts first, mechanisms second) grounded in those runs.
- The hardened run discipline becomes spec contract (see delta).
- Offline regressions pin whatever tuning changes.

**Non-Goals:**

- php relay in the loop; production config changes; new models/providers;
  anything from the proposal's out-of-scope list.

## Decisions

1. **Harness transport = stubbed `fetch` that plays the relay.** The agent
   POSTs `${base}/php/agentChat.php`; the stub forwards those calls verbatim
   (messages passthrough) to `${AGENT_API_BASE}${(/v1/ in base ? "" :
   "/v1")}/chat/completions` with the optional bearer, mirroring the relay's
   one bounded retry on wrapped 200 failures. The whole client machinery
   (extraction layers, gating, salvo cap, trace) runs unmodified.
   *Alternative:* bypass `useAgent` and script raw HTTP conversations
   (realProvider style) — rejected: does not exercise the loop, which is the
   thing under test. *Alternative:* run the real php relay — rejected:
   brings php runtime, config paths and real keys into vitest for no extra
   coverage; the relay's transport behavior was hardening-tested in phase 08.

2. **Endpoint discipline reuses realProvider's contract.** Same env vars,
   same collection-time probe, same skip-when-unreachable (offline suite
   excludes the file, as it excludes `realProvider.test.ts`; `tee` logs kept
   per the testing protocol). The file exports nothing to production code.

3. **Tool acceptance order follows the live-test preference.**
   `AGENT_TEST_MODEL` overrides; otherwise prefer `nemotron`/`mistral`/
   `qwen` (tool-capable), then fall back as realProvider does. Text-mode
   models stay welcome: the extraction layers carry them and they are the
   tier-"any" reality.

4. **Assertions are outcome-level, not transcript-level.** Real models vary;
   tests assert protocol outcomes: pendingPlan set only by a (possibly
   fenced) card, typed text inert, chip click runs the build, salvo/refusal
   notes on the wire, failure text absent from history, result design
   matches the target topology (fake workspace), hard invariants (unique
   ids/labels). Model-quality observations (wrong plan, chatty failures) are
   logged and recorded, never asserted. *Alternative:* exact transcripts —
   rejected: nondeterministic by construction.

5. **Portals and data are fixtures.** `search_datasets` / CKAN tools get a
   bounded fixture (a synthetic portal payload); `peek_dataset` fetches a
   fixture CSV URL through the stub (same shape as agentSession's
   `peekRelay`). No network beyond the model endpoint and those stubs.

6. **Tuning order = prompts, then mechanisms.** Prompt changes land only in
   `prompts.{de,en}.json` (deep-merge contract keeps both locales in sync);
   mechanism changes go into `agent.ts` and are additionally pinned as
   offline replay steps in `tests/agentSession.test.ts` /
   `tests/agentLoop.test.ts` (incident-to-test discipline). Every real-run
   finding is recorded (command, scope, result, tee log).

### Migration order

1. Harness file + fixture seam; offline suite still excl. (skip path green).
2. Record runs: hosted model first (fast, ~8 s turns), then local Ollama.
3. Tuning fixes with offline pins; re-run harness for each fix.
4. Spec delta validated; docs (`agent-assistant.md` tests section) updated.

### Third-party dependencies

None added or removed.

## Risks / Trade-offs

- [Model nondeterminism makes real-API tests flaky] → skip-by-default,
  outcome-level asserts only, generous timeouts (realProvider sizes: up to
  240 s), visibility-first runs before any hardening assert is added.
- [Hosted endpoint cost/limits] → few bounded conversations (one staged
  scenario, one drift probe), maxSteps left at the deploy-time config of
  the loops under test; no extra retry storms (relay retry mirrored once).
- [Slow CPU models (~90 s cold load per the config note)] → local record
  runs are one-shot and logged, not part of any routine suite.
- [Tuning drift: optimizing for one model] → every fix must keep the
  offline 198-test suite green and either generalize (locale prompts,
  bounded mechanisms) or state the model-specificity honestly in the docs.
- [Harness divergence from production relay] → the stub mirrors only the
  relay's documented contract (passthrough + one bounded retry); divergence
  risk is accepted as phase-08 already verified relay transport live.

## Open Questions

None — endpoint/model selection defers to env at runtime by design.
