# Tasks

## 1. Engine adapter layer (no UI yet)

- [x] 1.1 Create `src/services/localEngine/` with the engine interface
      (`probe()`, `complete(messages, {tools, signal})`, `dispose()`) and
      the builtin adapter: probe `LanguageModel.availability()` guarded by
      feature detection, `complete()` via `LanguageModel.create()` +
      `session.prompt()` with `responseConstraint` enforcing the
      `{reply, cards?, plan?}` envelope (strict-JSON fallback contract).
      Verify: `npx vue-tsc --noEmit` green; unit test stubs
      `globalThis.LanguageModel` for available/unavailable/downloading.
- [x] 1.2 WebGPU adapter (WebLLM): module keeps `@mlc-ai/web-llm` behind a
      dynamic `import()` in a Web Worker (`new Worker(new URL(...))`,
      existing vite lazy pattern); model table pinned
      (desktop 1.5B q4f16 / low-memory 0.5B q4f16 per `navigator.deviceMemory`
      + adapter limits + `navigator.storage.estimate()`); expose download
      progress via the existing initProgressCallback; `dispose()` unloads.
      Verify: adapter has no static import of web-llm in the main chunk
      (assert in a unit test via source scan or import meta), probe test
      with stubbed `navigator.gpu`.
- [x] 1.3 Tier chooser: order builtin → webgpu → none; `engineMode` setting
      overrides ("auto"|"builtin"|"webgpu"|"off" persisted in UserStore next
      to consent/expert/fullsize); never auto-download (webgpu tier returns
      "needs-consent" until confirmed with size + storage estimate).
      Verify: unit tests for tier order, override, consent gate.

## 2. Loop integration, no-login scope

- [x] 2.1 Refactor `src/services/agent.ts` call point: keep `callProxy()`
      for the server path; `send()` uses the local engine when
      `(!userStore.exists() && engine available) || user picked local`, and
      the login gate becomes tier-aware (static site + engine → allowed).
      Verify: extend the agent loop test with a stub engine — same tool
      calls, write gate, plan card and journal entries as the proxy path.
- [x] 2.2 Tool-subset filter for local runs (design D3): drop
      `search_datasets`/`find_related_datasets` manifests, keep
      getCatalog/getState/getPreview/peek_dataset-as-today/recipes/build
      tools with the write gate; add the fixed responseConstraint envelope
      and the system-prompt line "dataset search needs the logged-in
      workbench" (de/en locale files prompting).
      Verify: unit test asserts the manifest list for local mode; loop test
      with a "search" question returns the decline response shape.
- [x] 2.3 Memory discipline implementation: storage-quota precheck,
      abortable download with progress shown in the pane, `dispose()` on
      pane teardown/`engineMode: off`, OOM/load-failure fallback path that
      shows a short explanation and reverts to availability rules.
      Update (owner Android device evidence 2026-12-18): flaky mobile
      networks killed single weight-chunk fetches; the load now RETRIES
      up to 5x with backoff (transient errors only — OOM/device-lost fail
      fast) inside webgpu.ts, and WebLLM's chunk cache resumes 0%→74%
      between attempts (owner's manual catch-up observation became the
      automatic behavior). Retry events render as "retry N/4" in the pane
      (no fake -1%). Second device finding: after a successful load the
      first completion threw WindowSizeConfigurationError — the Qwen2.5
      model lib allows only ONE positive window value;
      chatOpts now send context_window_size (1024/2048) with
      sliding_window_size -1; pinned by a window-contract assertion in the
      scripted-engine test. Third device finding: prompt tokens 2317 vs
      context 2048 — the local tier is now EXPLAIN/HELP ONLY per owner
      decision (no build/edit tool execution at all, actions are nudged
      into plain-text answers): own compact system prompt (localSystem),
      recipes digest (listRecipes, localized), capped catalog anchor
      (8 lines low tier / 16 high), historyTurns 3, step budget 3, and
      window-aware budgets via LocalEngine.contextWindow (builtin 4096,
      webgpu 1024/2048 matching chatOpts). The model still knows how nodes
      work (catalog + options) and which recipes exist; building stays with
      the logged-in server path. Fourth device finding (Android):
      AbortError "Failed to execute mapAsync on GPUBuffer. A valid external
      instance reference no longer exists" — backgrounding/memory pressure
      kills the GPU device mid-run; the webgpu adapter now classifies that
      fingerprint (mapAsync/GPUBuffer/external instance reference/device
      lost) as recoverable, reloads the engine once from the chunk cache
      (fast, no download, worker torn down first) and answers; non-GPU run
      errors throw immediately. RuntimeError the engine can't recover →
      honest texts.engineDown, re-probe rebuilds on the next message.
      Follow-up on the retry chain itself (device evidence: reload →
      mapAsync again → "already disposed"): every PHONE now runs the 0.5B
      tier regardless of deviceMemory (UA-based; 1.5B repeatedly lost the
      GPU on phones), complete() grants up to 2 gpu reloads before giving
      up, and a fatal loss drops the engine from the index cache so the
      next message re-asks consent and rebuilds fresh instead of reusing
      disposed buffers.
      Fifth device finding: mapAsync persists even with the webgpu 0.5B
      model on that phone → WLLAMA (llama.cpp WASM, @wllama/wllama 4.1,
      self-hosted wasm asset) added as an ENGINE with PRIORITY on phones:
      auto tier order = wllama → webgpu on mobile, builtin → webgpu →
      wllama on desktop (owner directive: do not drop webgpu, wllama gets
      priority). GGUF verified against the HF api
      (bartowski/Qwen2.5-0.5B-Instruct-GGUF, Q4_K_M 379 MB), OPFS-cached
      resume downloads, n_ctx 1024, retry on transient chunk failures,
      storage budget required before offering (unknown = unavailable).
      Tests: phone priority, explicit engine, retry/fail-fast, runtime
      recovery; suite 42x green. Sixth device finding: the 1024-token
      window overflowed on the wllama tier — the low window now runs a
      tighter wire (maxChars 1600, historyTurns 1, maxSteps 2, titles-only
      recipe digest, 4 catalog rows sliced to 90 chars, max_tokens 200 in
      the wllama adapter) leaving the completion ~200 tokens of headroom
      inside n_ctx; high tier unchanged. Verify: unit tests — scripted transient/transient/ok
      load reaches ready, OOM throws at attempt 1, cap exhaustion throws
      after maxAttempts (tests/localEngine.test.ts)

## 3. UI: badge, settings, i18n

- [x] 3.1 AgentPane badge shows `${engine} · ${model}` for local runs and
      renders the consent dialog + progress + "unavailable" states; offline
      (`proxyState: down`) no longer disables the pane when an engine tier
      is available.
      Verify: component test with a stubbed store (badge text per tier,
      disabled logic matrix login × engine)
- [x] 3.2 SettingsPopover engine choice (auto/builtin/webgpu/off) persisted
      via UserStore; new locale keys `flow.settings.engine.*` + pane texts
      (de/en, both files).
      Verify: i18n test extended for the new keys (both locales present).

## 4. Verification

- [x] 4.1 Gates: `npm run build` (vue-tsc) + `npx vitest run`; assert the
      main chunk does not embed web-llm (bundle check script or manual
      chunk listing noted in the task).
      Verify: both gates exit 0.
- [x] 4.2 Device checklist (owner): Chrome desktop builtin tier Q&A on
      recipes/nodes/config without login; Android Chrome webgpu tier
      download consent + answer; iPhone SE expected dismissal (or 0.5B
      behavior); server login path regression spot check (writes + search
      tools intact). Evidence into docs/ notes. Enable steps if nothing is
      offered: chrome://version ≥ 148, chrome://components download
      "Optimization Guide On Device Model", hardware floors
      (22 GB disk, >4 GB VRAM / 16 GB RAM), console check
      `await LanguageModel.availability()`; webgpu via `navigator.gpu` +
      `chrome://gpu`. Verified-real so far: sandbox Chromium 158 headless
      exposes NEITHER API (probe evidence in task 4.1 rewrite) → honest
      "not on this device" line in Settings; real activation pending device.
      Verify: checklist walked; results recorded in phase notes.
- [x] 4.3 Sync `docs/todo.md`: item 5 (model bottleneck) gains the pointer
      that a no-login tier now exists in-browser; register any new protocol
      gap instead of tuning (per the item's policy).
      Verify: item text updated.

## 6. Outcome — removal (owner decision 2026-12-18)

- [x] 6.1 Remove the local-LLM option end-to-end after device findings:
      localEngine/ module + chromium-ai typings + tests deleted, deps
      `@mlc-ai/web-llm`/`@wllama/wllama` uninstalled, agent.ts/UserStore/
      SettingsPopover/AgentPane/agentPrompts/locales restored to HEAD
      state, prompt texts gone. What was tested (3 device rounds): see
      docs/agent-assistant.md note. Verify: vue-tsc + full suite on the
      restored tree (406 passed / 6 skipped = pre-experiment baseline);
      no `localEngine`/`@mlc` references in src/.
