# Tasks

## 1. Proxy and configuration (`~/repos/datencafe/php`, commit template)

- [x] 1.1 Create `php/agentChat.php` adapted from rag_demo (`remoteLlm.php` moved in): datencafe JWT verification with role claims, `messages`-array + optional `tools` passthrough, config.ini `[AGENT]` LOCAL/REMOTE routing (any → LOCAL + locking, user → REMOTE per-model), provider body quirks (mistral no seed, deepinfra seed, ollama non-streaming), size caps; verify with `php -l` and a curl smoke against a stub `config.ini` (dev path)
- [x] 1.2 Commit `config.ini.example` with tier/model fields and add CKAN portal entries to the `php/config.php` allow-list template; verify the real runtime config stays git-ignored and the template documents every field

## 2. Change journal + undo (`~/repos/datencafe/src/services`, `src/components/WorkFlow.vue`)

- [x] 2.1 Create `src/services/journal.ts` (Pinia): ordered actor-labelled entries with inverse + snapshot records, reverse-order undo engine, precondition refusal, snapshot entry support; add `tests/journal.test.ts` covering per-kind inverses (add/configure/connect/remove-with-offline-restore/import-snapshot), reverse-order pops and refusal-on-drift; verify `npx vitest run tests/journal.test.ts` passes
- [x] 2.2 Instrument the WorkFlow.vue chokepoints (newNode, ctx-menu removal, drag-edge connect, popover configure, loadFlow import) to record actor-labelled entries and expose undo status; positions and clearFlow excluded; verify typecheck and the full vitest suite stay green

## 3. Agent service layer (`~/repos/datencafe/src/services`, `src/assets/agent`)

- [x] 3.1 Create `src/services/designOps.ts` implemented by WorkFlow.vue on mount (validated addNode/configureNode/connectNode/removeNode/getCatalog/getState/getPreview with bounded outputs) and `src/services/agentTools.ts` (registry with `{name, description, inputSchema}` manifests + CKAN `search_datasets` (keyword backend, direct-then-proxy; `semantic` flag wired to the agent search endpoint) and `get_dataset` via direct-then-proxy and `peek_dataset` via the fetch stack); verify typecheck passes
- [x] 3.2 Create `src/assets/agent/prompts.de.json` and `prompts.en.json` (config caps, system, stage scripts, tool one-liners, card shapes, texts) with a committed deep-merge loader (partial locales fall back to English); add `tests/agentPrompts.test.ts` asserting both locales exist, every registered tool has a description and no prompt text is embedded in service code; verify via the new test
- [x] 3.3 Create the chat/loop service (Pinia chat store): messages + typed card payloads + per-call trace entries, run loop over the proxy with native tool-calling and the strict-JSON fallback (one repair round on malformed JSON), write gating via the plan-approval flag, step/token caps with graceful stop, client-side history trim; verify typecheck passes
- [x] 3.4 Add `tests/agentTools.test.ts`: tool manifest shape, write tools refused without approval, invalid actions rejected against real node paths (unknown type/port/connection), bounded outputs (≤5 rows, catalog digest), CKAN result mapping from a stubbed fetch; verify `npx vitest run tests/agentTools.test.ts` passes

## 4. Vector dataset search (`~/repos/datencafe/tools`, `~/repos/datencafe/public/php`)

- [x] 4.1 Create `tools/agentIndex.py` (stdlib + numpy): harvest a CKAN catalogue CSV (ka-tp `items1-*.csv` shape, chunked) → embeddings via the configured `[EMBED]` endpoint (BGE-M3 via Ollama or hosted IONOS) → write pgvector upsert SQL or the flat store (`vectors.bin` + `meta.jsonl`); verify by building an index from a head sample of `items1-karlsruhe.csv` and reporting shape/dims
- [x] 4.2 Create `tools/flatSearch.py` (stdlib http + numpy): top-k cosine service over the flat store; verify it returns the nearest rows for a sample query vector
- [x] 4.3 Create `public/php/agentSearch.php` (JWT-gated like agentChat.php): embed the query via `[EMBED]`, then backend `pg` (PDO → Postgres+pgvector HNSW) or `flat` (POST the query vector to the flat service), bounded card-shaped results, keyword fallback note when `[EMBED]` is down; extend `config.ini.example` with `[EMBED]`/`[SEARCH]`; verify with `php -l` and the curl smoke harness (stub embed + stub backend), covering both backends and the degraded path

## 5. Agent pane UI (`~/repos/datencafe/src/components`)

- [x] 5.1 Create `src/components/agent/AgentPane.vue`: bottom-docked collapsible drawer in the workpane (scrollable message list, typed cards, trace entries with actor badges, input, undo button with disable state and hover label, mode chip via `UserStore.expert`, model/tier badge, no-server disabled state); slot it into WorkFlow.vue and add the mobile route/modal entry point; verify typecheck and the full vitest suite stay green
- [x] 5.2 Confirm the serverless path: with the proxy unreachable the pane shows the degradation message from the prompts JSON and the workbench works unchanged; verify manually via `npm run dev` with no config

## 6. Documentation and integration check (`~/repos/datencafe/docs`)

- [x] 6.3 Live-test hardening rounds: provider-independent tool handling
      (tagged/JSON extraction, refusal retry), budget trimming instead of
      stop, repair caps with honest stop messages, reachability probe +
      login affordance, self-correction addNode errors; verified via
      regression tests and real-API suite

- [x] 6.1 Write `docs/agent-assistant.md` (proxy config fields + tier matrix, search/vector endpoint config + index rebuild, CKAN allow-list setup, prompts JSON contract, tools, journal/undo semantics) and link it from the README; verify the documented paths/commands exist as written
- [x] 6.2 Run `npm test` and `npm run typecheck` in `~/repos/datencafe`; record bundle delta and hand-over notes for `docs/phase-notes` in `~/projects/datencafe-upgrade/docs`; verify both commands exit 0