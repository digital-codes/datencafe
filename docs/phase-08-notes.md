# Phase 08 — agent assistant (notes and hand-over)

Split-08 change `split-08-agent-assistant` applied on the datencafe fork
(2026-12-11). Implements the interactive, graph-aware chat assistant with
CKAN dataset discovery (keyword + semantic vector search), a staged build
flow and journal-backed undo.

## Owner decisions recorded

- **CKAN transport (2026-12-11)**: not all CKAN portals enable CORS —
  discovery rides the phase-05 stack (direct → `corsProxy`; portal hosts
  go into the `access.ini [PROXY]` allow-list — originally the `config.php`
  template, moved with the config.php removal, see access.ini.example).
- **Vector search (2026-12-11, owner-verified options)**: server-side
  semantic search behind the one `search_datasets` tool — embeddings by
  **BGE-M3** (Ollama `bge-m3` or hosted IONOS `/v1/embeddings`), backend
  **pgvector** (Postgres+HNSW) or **numpy brute-force** (`flat`,
  tools/flatSearch.py, ka-tp ≈3.4k rows verified; govdata ≈550 MB builds
  chunked). No new browser/npm dependencies.
- **Local model testing (2026-12-11)**: Ollama `nemotron-3-nano:4b` as the
  dev/test LLM (slow CPU: first call ≈97 s model load, warm ≈14 s —
  `[LOCAL] timeout` must cover the load), production reference Mistral
  Small 3 (MoE).

## What landed (fork, uncommitted at session end)

- `public/php/agentChat.php` + `locking.php` + `config.ini.example`
  (commit-and-fill; runtime `config.ini` git-ignored): stateless relay
  adapted from rag_demo — datencafe JWT + role claims, `messages` array
  (client-side history/follow-ups), optional `tools` passthrough, tier
  routing any→LOCAL (file lock), user→REMOTE with named per-model entries,
  provider body quirks, hard caps (msg/chars/tools), 413/400/502 surfaces.
  Smoke: 11/11 matrix + real Ollama round trip.
- `public/php/agentSearch.php`: JWT-gated semantic search (embed query →
  pgvector or flat backend); `[EMBED]`/`[SEARCH]` config; keyword fallback
  client-side on embed failure. Verified end-to-end against real Ollama
  BGE-M3 + flat service on a ka-tp head sample.
- `tools/agentIndex.py`, `tools/flatSearch.py`: offline index (chunked
  harvest → BGE-M3 → vectors.bin+meta.jsonl+dim.json / pgvector upsert
  SQL) and the stdlib+numpy cosine top-k service
  (digital-codes/ragExample/search shape, no flask/joblib).
- `src/services/{journal,designOps,agentTools,agentPrompts,agent}.ts`:
  append-only actor-labelled journal with reverse-order undo and captured
  inverses (offline re-add incl. PubStore snapshot; import = one snapshot
  entry; positions/`clearFlow` excluded); validated write seam registered
  by WorkFlow; 10 MCP-shaped tools (gated writes); prompts deep-merge
  loader (`src/assets/agent/prompts.{de,en}.json` — **all** prompt text,
  per spec); chat store with native tool-calling loop + strict-JSON
  fallback (one repair round), plan-approval write gate, step/token caps,
  history trim.
- `WorkFlow.vue` chokepoints journaled: toolbar add (`createFlowNode`
  extraction), ctx-menu removal (full snapshot), drag-edge connect
  (`wireEdge` extraction, actor-aware), edge removal, popover configure
  (prior options captured), loadFlow import snapshot; executor registered
  for undo (`reAddNode`, configure/materialise, wire, clear+re-import).
- `src/components/agent/AgentPane.vue` slot into `src/views/WorkPage.vue`:
  bottom drawer, typed cards + plan approval, trace chips with actor
  badges, undo button, model/tier badge, mode chip (`UserStore.expert`),
  fullscreen on mobile, no-server state; i18n keys `titles.agent.*` added.

## Verification

- `npm run typecheck` — clean. `npm test` — 19 files / 147 tests green,
  incl. journal (6), agentTools (7), agentPrompts (5), degradation (2).
- Proxy matrix 11/11 (tiers, model routing/refusals, 413 caps, tool_calls
  round trip) + real LLM/embedding round trips documented above.
- Bundle: WorkFlow 1472.1 kB (+3.3 kB vs phase 07), AgentPane lazy chunk
  24.0 kB (9.3 kB gzip); whole agent loop is tree-split from the canvas.
- Known intermittent: 1 timing-flaky test appearing only occasionally
  under full parallel suite runs (event-order tests; green on immediate
  rerun, stable in isolation) — pre-dates phase 08 services, worth a
  dedicated look before phase 09.

## Hand-over for phase 09 / later

- Tool manifests are MCP-shaped (`{name, description, inputSchema}`);
  lifting any tool to an MCP server changes only its backend.
- Vector index: rebuild after portal harvest updates
  (`tools/agentIndex.py --csv ... --portal ...`); for govdata run with
  `--backend pg` and stream the SQL; the flat service binds 127.0.0.1.
- The journal is session-scoped; `clearFlow` resets it. If callers add new
  mutation paths, They MUST record at the chokepoint or route through the
  existing functions (actor parameter decides agent/user entry labels).
- History is client-side only (reload clears); if persistence is wanted,
  add a journal/messages serialisation to the design document — protocol
  change requires spec work (out of phase 08 scope).
