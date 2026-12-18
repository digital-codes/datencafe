# Design

## Context

Research (2026-12-18, owner question "can we use something like
webllm.mlc.ai — and Chrome's built-in LLM?"):

| Engine | Platform reality (verified Dec 2026) | Tool calling | Download | Fit |
|---|---|---|---|---|
| Chrome Prompt API (Gemini Nano) | Web-stable in Chrome 148; desktop only (Win10/11, macOS 13+, Linux, Chromebook Plus) — Google's docs: Chrome for Android/iOS **not supported**; ≥22 GB free disk; GPU >4 GB VRAM or CPU 16 GB RAM; unmetered first download | none (JSON schema `responseConstraint`, samplingMode enums) | browser-managed, zero cost to the app | explain/Q&A on eligible desktops — best UX, no app-side model hosting |
| WebLLM `@mlc-ai/web-llm` | WebGPU; desktop Chrome/Edge/Safari 26, Android Chrome; iOS 26 Safari has WebGPU but ~1–1.4 GB/tab budget → only 0.5B-class models, borderline | native "WIP"; safe via the existing JSON-fallback loop | 0.5B q4f16 ≈ 0.3–0.5 GB, 1B ≈ 0.9 GB; Cache API/IndexedDB/OPFS backends | desktop + Android tier; iOS attempt behind guard |
| wllama `@wllama/wllama` (llama.cpp WASM) | WASM SIMD everywhere incl. iOS Safari (~4 GB wasm space, OPFS cache), optional WebGPU hybrid; v4 has OpenAI-compatible API **and tool calling**; multi-thread needs COEP/COOP headers | yes | GGUF as-is (~0.4 GB for 0.6B Q4) | the only credible iOS path, second dependency |
| Transformers.js | ONNX Runtime Web (WASM/WebGPU); text generation without chat-template/tool support for instruct loops; slow KV-cache story | no | moderate | not suitable for an interactive tool loop |

Project facts (from code inspection): the tool loop lives fully client-side
(`src/services/agent.ts`; `useAgent` store, `buildWire()`, guards, salvo cap,
write gate + plan cards, strict-JSON fallback `sendJsonFallback()`); the ONLY
model choke point today is `callProxy()` → `${base}/php/agentChat.php` with a
hard login gate. Tool manifests already speak the OpenAI shape
(`openAITools()` in `agentTools.ts`), and the tagged/JSON fallback path
(`extractToolCalls()`, envelope `{reply, cards?, plan?}`) works with plain
text models — exactly what the Prompt API needs. Knowledge for an
explain-assist is embedded already: `nodeTypes.json` (en/de labels/infos),
recipe JSON, `designOps` state/preview. Bundle: no manualChunks today; only
route-level dynamic imports (the established lazy pattern); the ML dep would
be the first heavy one since the tfjs removal (split-06).

## Goals / Non-Goals

Goals: no-login assist tier working on the static-site deployment; tiered
engines (builtin → webgpu → unavailable); memory discipline with the
tightest budget on iOS; zero regressions to the logged-in server path; lean
bundle (engines load only after opt-in).

Non-Goals: replacing the proxy; remote models without login; streaming UI;
wllama integration (recorded below); search without the JWT endpoints.

## Decisions

### D1 — One internal engine interface, engines as adapters
`src/services/localEngine/` exposes
`probe(): Promise<EngineTier[]`|none>` and
`complete(messages, {tools, signal}) → OpenAI-shaped choice` plus
`dispose()`. `agent.ts` swaps `callProxy()` vs the adapter behind the same
loop; the strict-JSON/tagged fallback path is the default contract for
builtin (no tool calling) and stays available for webllm. Rationale: the
loop, guards and write gate stay untouched; each engine maps into OpenAI
message shapes at the adapter.
- Alternative: native tool-calling wiring per engine — WebLLM's is "WIP",
  Prompt API has none; doubles protocol surface for no gain → rejected.

### D2 — Tier order builtin → webgpu → unavailable; iOS gets the 0.5B budget or nothing
- builtin (Prompt API): `LanguageModel.availability()` probe; zero download;
  `responseConstraint` enforces the `{reply, cards?, plan?}` envelope;
  `samplingMode: "predictable"` for grounded explain answers; session per
  send (context reset per run keeps `historyTurns` semantics client-managed).
- webgpu (WebLLM): dynamic `import("@mlc-ai/web-llm")` inside a Web Worker
  (established WebLLM pattern; keeps the main thread free for canvas/large
  panels); model table pinned: desktop `Qwen2.5-1.5B-Instruct-q4f16_1-MLC` /
  Android + iOS-guard `Qwen2.5-0.5B-Instruct-q4f16_1-MLC`; storage estimate
  via `navigator.storage.estimate()` before opt-in; Cache API backend default
  (same-origin, evicts cleanly under pressure via SWR).
- iOS: adapter-limits probe (`gpu.requestAdapter()` → limits + `deviceMemory`)
  caps the offer at the 0.5B class; if WebGPU is missing or the estimate
  fails the budget, tier dismissed → assistant falls back to server/disabled.
  iOS memory reality respected exactly as the owner allowed: best effort,
  desktop/Android remain the "good performance" tier.
- wllama: deferred (open question) — single-thread builds avoid COEP/COOP
  conflicts with cross-origin portal data but cost speed; revisit only if
  iOS users actually need on-device assist after the webgpu attempt ships.

### D3 — No-login tool filter at the registry, not the loop
The no-login run passes an allow-list (`READ_CLIENT_TOOLS + WRITE_TOOLS` minus
anything touching `/php/agentSearch|agentRelated` and proxy fetch callers:
`search_datasets`, `find_related_datasets`; `peek_dataset` keeps today's
login behavior where it needs the proxy). Unavailable tools are dropped from
the manifests, and the system prompt gains a fixed line (locale files) telling
the model to say dataset search needs the workbench login. Keeps the loop and
guards byte-identical between paths.

### D4 — Settings/badge surface, persisted via UserStore
New persisted `UserStore` field pattern (like consent/expert/fullsize):
`engineMode: "auto" | "builtin" | "webgpu" | "off"`; SettingsPopover switch +
AgentPane badge extension `${agent.model} · ${tier}` → on local runs shows
`builtin/nano` or `webgpu/qwen0.5b` etc. Auto mode uses the tier probe result
each session (never silently downloads: first webgpu use asks with size +
storage estimate).

### D5 — Verification strategy
- Unit: adapter probe tiering (stubbed `LanguageModel`/`navigator.gpu`),
  memory guard math, tool allow-list filter, engine `complete()` mapping —
  no network.
- Loop test: `useAgent.send()` against a stub engine asserting the JSON
  fallback protocol produces the same tool calls/journal entries as the
  proxy path (extend the existing agent loop test patterns).
- Manual/device: Chrome 148+ desktop (builtin), Android Chrome (webgpu
  0.5B), iPhone SE (expect dismissal or 0.5B-class behavior) — checklist in
  tasks; no login required for any step.

## Risks / Trade-offs

- [Builtin tier is a Chrome desktop subset only] → tier probe is cheap and
  honest; Android/iOS audiences get webgpu or nothing — matches owner's
  acceptance ("if good performance only on android+desktop, go for it").
- [Model quality at 0.5–1.5B for explain Q&A with catalog anchoring] →
  answers grounded via the existing catalog anchor + recipes; run discipline
  guards (salvo cap, tool-error cap, repair cap) already target small models;
  the plan card gate keeps write actions supervised. If quality fails a
  specific protocol gap, that becomes a new todo item per the existing model
  selection policy (todo item 5).
- [First WebGPU download ~0.3–0.9 GB on mobile data] → explicit consent gate
  with size + storage estimate; default engineMode "auto" never starts a
  download without the divider dialog.
- [Web Worker + Vite + WebLLM wasm-lib URLs] → model libs load from the
  pinned CDN per WebLLM convention; static-site friendly (no our-origin
  hosting needed); SRI/hash pinning can be added later if the owner wants
  supply-chain hardening.
- [Prompt API is still chrome-flag/origin-trial adjacent] → code probes
  `LanguageModel.availability()` and treats any absence as tier-unavailable;
  no UI promises beyond availability.

## Migration Plan

Additive: adapter module + settings/badge + gating. No data schema changes;
server config untouched. Rollback = remove the engine module and settings
entries (server path identical to today behind the unchanged callProxy).

## Open Questions

None blocking. Deferred: wllama/WASM iOS fallback (D2), model-SRI pinning
(supply chain), streaming chat UI.
