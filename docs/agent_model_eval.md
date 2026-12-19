# Real-model evaluation — agent harness (2026-12-13)

Change context: `agent-smallmodel-tuning` (combined realProvider x agentSession
harness). This is the first full staged-flow comparison of OpenAI-compatible
models against the SAME strict replay: greet/anchor → peek (fixture CSV) →
plan card (envelope-tolerant) → typed-"ok" inert → chip-gated build →
result-design asserts (filter on a data class, drop of the class column,
numeric-axis chart, edge chain, unique ids/labels, invariant history).

## Method (protocol per docs/phase-08-handover.md items 24/25)

- Harness: `tests/agentModelSession.test.ts` — the real `useAgent` loop with
  a fetch stub playing the php relay (one bounded retry mirror), the
  stateful fake workspace with production option/port semantics, bounded
  CKAN/peek fixtures. Skips itself without `AGENT_API_BASE`.
- Command per model (key only via env, from the git-ignored
  `public/php/config.ini` `[REMOTE]`):
  ```bash
  AGENT_API_BASE=https://api.deepinfra.com/v1/openai \
  AGENT_TEST_MODEL=<model id> AGENT_API_KEY=<from config.ini> \
  npx vitest run tests/agentModelSession.test.ts 2>&1 | tee /tmp/opencode/vitest-<tag>.log
  ```
- Asserts are outcome-level (the contract, not one transcript);
  nudges ("setze den plan fort …") model the user-steered staged flow.
- All runs in this record used the change's final tuning state (prompt
  envelope/reuse/no-removal rules, build-stage injection, fence/prose
  envelope recycling, recipe `filter-by-data-class` updated with the
  drop-between-filter-and-chart step + numeric-axis rule).

## Results

| model (deepinfra) | staged conversation | duration | record |
|---|---|---|---|
| `Qwen/Qwen4-35B-A3B` | **PASS** (exact target: load → selrows → renamecols-drop → barplot) | 16–28 s | `/tmp/opencode/vitest-Qwen_Qwen4-35B-A3B.log`, `/tmp/opencode/vitest-final-Qwen_Qwen4-35B-A3B.log` |
| `deepseek-ai/DeepSeek-V4-Flash` | **PASS** (valid variant: selvalues→selrows chain; brief tableplot detour self-corrected later) | 30–54 s | `/tmp/opencode/vitest-deepseek-ai_DeepSeek-V4-Flash.log`, `/tmp/opencode/vitest-final-deepseek-ai_DeepSeek-V4-Flash.log` |
| `nvidia/NVIDIA-Nemotron-3.5-Lightning` | **FAIL** on the target design (5+ runs; see per-model notes) | 20–35 s | `/tmp/opencode/vitest-final-nvidia_NVIDIA-Nemotron-3_5-Lightning.log` |
| `openai/gpt-oss-120b` | **nondeterministic**: 1 PASS (359 s), 1 FAIL (malformed plan JSON) | ~360 s | `/tmp/opencode/vitest-openai_gpt-oss-120b.log` |
| `XiaomiMiMo/MiMo-V2.6-Flash` | **aborted by owner before any result** (observed slow from the first turns) | — | `/tmp/opencode/vitest-XiaomiMiMo_MiMo-V2.6-Flash.log` (empty) |

### Owner note (confirmed by all timings)

gpt-oss-120b and XiaomiMiMo are **significantly slower on deepinfra** than
the other three models — multi-minute conversations are not practical for
the interactive pane. Evaluation was finished for nemotron, DeepSeek-V4-Flash
and Qwen4-35B-A3B per the owner's call.

### Reproducibility rounds (final tuning state, post recipe update)

- `Qwen/Qwen4-35B-A3B`: 3 of 5 runs fully green
  (`/tmp/opencode/vitest-final-drift-qwen*.log`). The two failures share one
  shape: the plan arrives as Markdown numbering + at times an empty
  `plan: []` envelope instead of the strict-JSON card (text-mode envelope
  compliance is nondeterministic, ~60% in this record). **This is the one
  remaining open tuning item (owner deferred further tuning).**
- `deepseek-ai/DeepSeek-V4-Flash`: 2 of 2 green.
- `nvidia/NVIDIA-Nemotron-3.5-Lightning` (remote): 6+ runs, protocol green,
  target-design drift persistent (dup loader + drop after chart) — not
  fixed by any prompt/mechanism round of this change; model-quality limit.
- Local Ollama (`nemotron-3-nano:4b`, CPU,
  `/tmp/opencode/vitest-local-nemotron-3-nano.log`): answered an EMPTY turn
  after ~84 s and never issued the peek call — multi-step conversations are
  practically unfeasible at CPU scale (confirms phase-08 item 1).

## Per-model notes

- **Qwen4-35B-A3B** — cleanest run of the batch. Built the exact target
  shape in one build round after the chip (loadcsv url ok, selrows
  columns=Stadtteil filter=Nordweststadt ok, renamecols drop ok, barplot
  numeric axis ok), invariants held. toolSupport probe: text (extraction
  layers carried it).
- **DeepSeek-V4-Flash** — also fully green, two valid variants did cost one
  extra nudge (a tableplot statistics detour it removed itself later —
  consistent with the recipes, not harmful).
- **Nemotron 3.5 Lightning** (current `config.ini [REMOTE]` default) —
  protocol behavior is solid (greeting, anchors, card, chip gate, honest
  tool-error stops, invariants), but the DESIGN drift persists in every
  long run: (1) it re-adds `loadcsv` instead of configuring the node it
  created itself in the plan turn, (2) it wires the drop AFTER the chart
  (filter → barplot → renamecols), leaving the wrong result semantics even
  when all classes are present. Both drift points are exactly what the
  updated `filter-by-data-class` recipe and the system reuse rule target —
  the model does not reliably pull the recipe on its own (stages.build
  makes it mandatory; compliance is model-side). Verdict: keep as the local
  CPU/tier-any reference, not as the hosted remote default.
- **gpt-oss-120b** — one full pass (slow), one failure caused by invalid
  plan JSON (each step's `detail` carries a double-serialized JSON and one
  stray `\"}` — `JSON.parse` refuses; the envelope is then correctly NOT
  rendered). Nondeterministic JSON hygiene + the 6-minute duration make it
  a poor pane model despite its reasoning depth.

## Tuning yields shipped with this change (all model-independent, pinned offline)

- Strict-JSON envelope contract + node-reuse + remove-only-on-request rules
  in the `system` prompts (de/en).
- `stages.*` is no longer dead config: an approved plan injects the
  build-stage instruction (one call per step, verify, STOP) into the wire.
- Envelope recycling: fenced JSON extracted from prose, bare JSON extracted
  from prose; a re-presented plan card during an APPROVED build continues
  the run instead of halting it.
- Recipe `filter-by-data-class` now encodes the full owner flow:
  reuse-existing-source → selvalues → selrows (port B) → **drop (renamecols
  empty target, between filter and chart)** → numeric-axis chart.

## Recommendation

1. Practical hosted default for the pane: **`Qwen/Qwen4-35B-A3B`** (exact,
   fastest) with `deepseek-ai/DeepSeek-V4-Flash` as the alternative — both
   passed the same strict replay.
   **Owner decision 2026-12-13: Qwen4-35B-A3B adopted as the runtime
   `[REMOTE]` model** (git-ignored `public/php/config.ini`, deployment
   config only, nothing committed in the repo); further remote testing
   (harness reruns, drift probes) runs against it.
2. Keep Nemotron 3.5 Lightning as the tier-any/local reference; the remote
   path is the practical one for multi-step builds (phase-08 item 1
   confirmed by this eval).
3. Re-verify any deployment with the harness env vars above; the harness
   also asserts the small-model compensations against whatever model is
   configured, so a model swap is one command away from a verdict.

## Suite state at eval time

- Offline agent-related files: 66/66 green (`tests/agentLoop`,
  `agentSession`, `agentPrompts`, `agentTools`, `agentBackendBusy`,
  `journal`, `pipelineGraph`), `vue-tsc` clean — log
  `/tmp/opencode/vitest-agents.log`.
- One deepinfra gpt-oss run with the whole offline suite attached came in at
  208 tests / 1 failed (the conversation itself — see per-model notes).
