# Proposal

## Why

The agent/assist layer currently hard-gates on the JWT proxy (`agent.ts`
`callProxy` + `send()` login gate): without a server the assistant is
disabled, and todo item 5 records that small hosted models are the ops
bottleneck. Meanwhile 2026 browsers ship usable in-browser engines —
Chrome's built-in Prompt API (Gemini Nano, Chrome 148 web-stable, desktop
with ≥22 GB disk and 4 GB VRAM per developer.chrome.com/docs/ai/prompt-api),
WebGPU runtimes like WebLLM (`@mlc-ai/web-llm`, OpenAI-compatible, worker
isolation), and WASM runtimes like wllama (llama.cpp, tool-call support, no
GPU needed). A no-login, zero-key assist tier that explains recipes, node
functions and configuration options on the current design would remove the
login wall for the most common teaching questions and work on the plain
static-site deployment.

## What Changes

- Add a client-side engine adapter layer behind the existing tool loop: the
  loop keeps its wire assembly, guards and tools; only the model call point
  changes (today the single choke point is `callProxy()` in
  `src/services/agent.ts`).
- Engine tiers, chosen automatically and shown in the pane badge:
  1. `builtin` — Chrome Prompt API where `LanguageModel.availability()` says
     runnable (desktop Chrome 148+); zero model download for the user,
     JSON-schema constrained replies via `responseConstraint`.
  2. `webllm` — WebGPU (desktop + Android Chrome; iOS 26 Safari attempt
     only with the 0.5B model behind a memory guard), lazily imported
     `@mlc-ai/web-llm`, weights fetched on first use into the Cache API.
  3. absent engines degrade to today's behavior: disabled assistant with
     the login hint when a server exists, or a clear "engine unavailable"
     state otherwise.
- No-login scope: the tool set for the local engine is the client-side
  subset (catalog, state, preview, recipes, build/edit tools with the
  existing write gate and design journal); dataset search/related tools stay
  login-gated and surface a "sign in" hint instead (they proxy through JWT
  endpoints).
- Memory discipline on mobile: storage estimate + engine-reported limits
  gate model loading (0.5B model on iOS/low-memory devices, 1B-class
  otherwise); explicit user opt-in before the first multi-hundred-MB
  download, unload path to free memory; iOS applies the tightest budget and
  may end up unsupported in practice — the other tiers still ship.
- Engine choice surfaced in Settings (persisted like consent/expert) + pane
  badge dimension; server path unchanged.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `agent-assistant`: the provider requirement gains "or a no-login in-browser
  engine" (credentials scenario untouched — server keys stay server-side);
  the access-tier requirement's "no server → assistant disabled" scenario is
  amended to a client-tier fallback; new requirements for engine
  availability/selection, no-login tool scope, and mobile memory discipline.

## Impact

- `src/services/agent.ts` — engine call-point refactor (keep `callProxy` for
  the server path), local-mode send gating, tool-subset filtering.
- New `src/services/localEngine/` adapter module(s): availability probing
  (`LanguageModel` / `navigator.gpu` + adapter limits / storage estimate),
  engine loaders (dynamic `import()` — bundle stays lean), message format
  mapping to the OpenAI-compatible loop.
- `src/components/agent/AgentPane.vue` badge + offline state; `SettingsPopover.vue`
  + `UserStore` persisted engine preference; `src/locales/*` new keys.
- Tests: adapter unit tests (availability tiers, memory guard, tool-subset),
  loop test with a stub engine (no network), spec-visible behavior only.
- iPads/computers without WebGPU/built-in AI: unchanged (assist stays
  disabled as today, or login path as today).

## Out of Scope

- Replacing the server `[REMOTE]`/`[LOCAL]` proxy path or moving model keys
  client-side.
- Dataset search/related tools without login (JWT endpoints) — those keep
  their gate; keyword portal search stays as today.
- Audio/image modalities of the Prompt API; training/fine-tuning; streaming
  chat UI (loop is single-shot per step today; streaming stays a follow-up).
- wllama/WASM as a third engine in this change (design records it as the
  iOS fallback candidate; its COEP/COOP header cost is not decided here).
- Android/iOS "built-in AI": Google's docs list Android/iOS as not supported
  for foundation-model APIs — not usable.

## Outcome (owner decision 2026-12-18, after three device rounds)

NOT shipped. The option was fully implemented (builtin/webgpu/wllama adapters,
consent flow, explain-only budget) and then removed end-to-end after on-device
findings: builtin Prompt API absent on the available browsers (sandbox
Chromium 158 headless exposes neither API), WebGPU device loss repeated on
Android even with the 0.5B model (mapAsync AbortError, reload loop), and the
wllama WASM tier completed ops but the 0.5B answer quality was unacceptable.
Code removal restores the pre-experiment tree; the tested-what note lives in
docs/agent-assistant.md ("No-login local engine tier (tested and removed)")
and docs/todo.md (revisit item). skip_specs: no spec-level behavior ships.
