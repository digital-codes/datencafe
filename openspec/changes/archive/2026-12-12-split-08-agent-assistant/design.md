# Design

## Context

Umbrella D14 + the `agent-assistant` spec (this change) define a chat
assistant that reads the graph, recommends datasets/operations and edits the
design via validated paths. Material to build on:

- `analysis/rag_demo/public/php/llmaChat.php` + `remoteLlm.php`: JWT-guarded
  OpenAI-compatible relay with `config.ini` (LOCAL tier with file locking,
  REMOTE per-provider model/key/URL, provider-specific body quirks —
  mistral no seed, deepinfra seed, ollama non-streaming). Single-shot:
  builds `[system, user]` fresh per call — no history, no tool support.
- datencafe already has its own auth/proxy stack (phase 05):
  `UserStore` JWT with role claims (`any`/`dummy`/`user`), same-origin
  `corsProxy` with SSRF allow-list (`php/config.php`), 3-step fetch
  strategy in `DcNode.fetchFile` (direct → proxy-if-logged-in → manual
  bridge).
- Phase 07: valid 0.8 design documents (`validateDesign`), per-node
  `specs` serialised, validated write paths (`nodeFactory`/`configure`/
  `msgOn`, ctx-menu removal, drag-edge connect, popover configure) all
  funnel through `WorkFlow.vue` chokepoints.
- Owner decisions recorded in the proposal: CKAN transport = phase-05
  proxy stack (direct, `corsProxy` fallback, allow-list entries);
  reference model Mistral Small (MoE) via OpenAI-compatible config only.
- Constraints: no new npm dependencies; static site must work without a
  server; prompts in JSON only; de/en locale.

## Goals / Non-Goals

**Goals:**
- Interactive staged build flow (search → scope → plan → build → review)
  with choice/plan cards and per-call chat traces — the learner steers.
- A single change journal covering agent AND manual edits, with
  undo-by-step (reverse-order inverses, offline restore).
- Thin stateless PHP proxy (keys + tiers only); conversation history owned
  by the client.
- All prompts/labels from committed locale JSON files (de/en).
- Bounded context and step/token caps; graceful degradation without a
  server or provider.

**Non-Goals:**
- MCP servers (tool manifests are MCP-shaped so a later lift is possible).
- Vector search as a shipped feature this phase — the `search_datasets`
  interface is finalised so an index-backed search slots in later (see D6
  / Open Questions).
- Voice, prompt-editing UI, journal persistence across reloads, tfjs
  security debt (split-06), short-message streaming UI complexity.

## Decisions

### D1 — Proxy: adapt rag_demo, keep it a dumb relay
`php/agentChat.php` (+ `config.ini.example` with an `[AGENT]`/models
section; runtime config git-ignored) copied from `llamaChat.php`/
`remoteLlm.php` with three changes:

1. **JWT check reuses datencafe's own token verification** (the phase-05
   `config.php`/public-key path with role claims), not rag_demo's
   `llamaCheckToken`.
2. **`messages` array accepted** (and echoed back untouched) — the client
   sends system + trimmed history + turn results each call; the proxy
   stays stateless (consistent with the sealed-state decision), so
   follow-ups are the client's re-sends. Tight input validation: array of
   `{role, content}` objects, size-capped.
3. **Tool definitions accepted and forwarded** (`tools`/`tool_choice`
   fields pass through to OpenAI-compatible backends that support them);
   for text-only backends the client asks for strict-JSON envelopes and
   validates locally. The proxy never parses/validates tool semantics —
   it relays.

Tier routing comes from config: `any` → LOCAL (ollama, locking), role user
→ REMOTE per-model endpoint/key/id. Requests naming a model outside the
caller's tier are refused (400). The `corsProxy` config allow-list gains
the configured CKAN portal base URLs (template committed).

*Alternative considered:* server-side tool loop (proxy executes tools) —
rejected: the page owns the graph; tools must run client-side, and a
stateful server loop contradicts the sealed-state decision.

### D2 — Client-side tool loop with stage gating
`src/services/agent.ts`: a Pinia chat store — messages, trace entries,
stage state, run caps. Loop per run (one user message → assistant actions
until the model ends its turn):

1. send `{messages, tools?}` via the proxy;
2. native `tool_calls` → execute each through `agentTools.ts` (one at a
   time, validated, bounded results), append tool messages, re-send;
   text-only backends instead get a strict-JSON envelope request
   (`{"action": …}` or `{"reply": …}`) parsed and validated client-side —
   one action per turn, malformed JSON triggers one repair round with the
   parse error fed back, then plain-text echo of the failure;
3. a run ends on a plain message or a card payload; `isWriteAllowed` is a
   chat-store flag that flips **true only when the user approves a plan
   card** (or issues a single direct op) — write tools called without it
   return a refusal to the model (which prompts JSON scripts teach it to
   present instead);
4. caps: max steps per run and a rough token estimate per message set
   (constants in the prompts JSON config section), exceeded → graceful
   stop with summary.

### D3 — Tools (exact set, small schemas)
`src/services/agentTools.ts`: a registry keyed by name; each tool declares
`{name, description, inputSchema}` (MCP-shaped so a later MCP lift is
mechanical) and an implementation. `WorkFlow.vue` registers its validated
operations in a `src/services/designOps.ts` service on mount (the page
owns the graph; the service is the seam the agent talks to):

| tool | kind | notes |
|---|---|---|
| `getCatalog` | read | compact digest of `nodeTypes.json`: id, group, option ids/types — no labels/essays |
| `getState` | read | nodes (id, classname, options-current, `specs`), edges, plus journal tail (see D5) |
| `getPreview(nodeId?)` | read | ≤5 rows per node, from the PubStore |
| `peek_dataset(url)` | read | first rows + inferred dtypes via the phase-05 fetch stack (`testFetch`/proxy/xlsxReader/`csvParse`) — no node created |
| `search_datasets(query, opts)` | read | CKAN `package_search` (q/fq/rows, portal-chosen); direct → `corsProxy` fallback; bounded result mapping |
| `get_dataset(id)` | read | CKAN `package_show` → distributions (title, format, URL) |
| `addNode(type)` / `configureNode(id, options)` / `connectNode(src, dst, port)` / `removeNode(id)` | write | go through the same `WorkFlow` paths the toolbar/ctx-menu/popovers use; actor = `agent`; refused unless `isWriteAllowed` (single direct ops are one-step runs the user initiated) |

CKAN portals come from configuration: `datasets.template.json` remains the
curated recommendation seed; portal base URLs (for the search tools) are
part of the same template file. Curated entries carry the same shape the
cards render.

### D4 — Interactive flow = prompt contract + message payload types
`src/assets/agent/prompts.{de,en}.json` (single file per locale, one
committed loader with fallback):

```json
{ "config": { "maxSteps": 12, "maxChars": 30000, "historyTurns": 12 },
  "system": "...", 
  "stages": { "search": "...", "scope": "...", "plan": "...",
               "build": "...", "review": "..." },
  "tools": { "<tool>": "one-liner" },
  "cards": { "datasetCard": {…shape…}, "planCard": {…} },
  "texts": { "traceLabels": {…}, "noServer": "…", "budgetStop": "…" } }
```

The loader deep-merges with a committed English default so a partial
de-file cannot break the pane. Assistant messages carry typed payloads
(`{text, cards?}` — dataset cards, plan cards, trace chips rendered by
pane components); a plan approval button submits the canned confirmation
text from `texts` as a normal user message (keeps one message type in the
protocol). Stage scripts instruct: after read/search tools present and end
the turn; writes only inside `build`; always cite real ports/columns from
`specs`.

### D5 — Journal: everything through the chokepoints
`src/services/journal.ts` (Pinia): ordered entries
`{id, actor: 'agent'|'user', kind, label, do: <recorded at apply>,
inverse: {…}, snapshot: {…}}`, recorded **only at the existing
`WorkFlow.vue` chokepoints** (`newNode`, ctx-menu removal, drag-edge
connect, popover `configure`, `loadFlow`) plus `designOps` (agent writes
reuse the same paths, so the actor flag is the only difference):

| write | inverse | capture at apply |
|---|---|---|
| addNode | existing removal path | — |
| connect | disconnect that edge | — |
| configure | restore previous options | prior options array |
| removeNode | re-add + reconnect + signalling | full `json()` + edges + PubStore item (offline restore) |
| loadFlow | clear + re-import | pre-import design snapshot |

Undo pops in reverse order, applies inverses via the same validated paths,
refuses with a plain message when the live state fails the captured
precondition (positions excluded; `clearFlow` not journaled). The undo
button (footer, next to mode chip/model badge) and chat phrases
("revert last/all", "modify …") drive the same store; undo writes a new
journal entry ("nothing discarded").

### D6 — Vector dataset search (shipped, server-side, BGE-M3)
The dataset-discovery surface stays one tool —
`search_datasets({query, rows?, tags?, semantic?})` — with two backends
chosen by deployment config, so a small model uses one schema:

- **keyword (default)**: CKAN `package_search` full-text/fuzzy via the
  agent search endpoint (direct → `corsProxy` where CORS blocks).
- **semantic** (`semantic: true`): server-side vector search over
  pre-harvested CKAN catalogue rows (name + description), embeddings by a
  **BGE-M3-style multilingual model** (~1024-dim, strong German) served
  from local Ollama or hosted IONOS (owner-verified options, 2026-12-11).

Concrete plumbing (keys/tokens stay server-side):

```
OFFLINE (ops tooling, not shipped)          RUNTIME
tools/agentIndex.py                          public/php/agentSearch.php (JWT-gated)
  harvest CSV (title+notes rows)  ──index──>  1. embed query   -> [EMBED] url (Ollama
  -> embeddings (BGE-M3 via [EMBED])            bge-m3 or IONOS OpenAI-compatible)
  -> pgvector upserts OR flat store          2. backend:
                                               - 'pg'   : PDO -> Postgres+pgvector
                                                 (HNSW ORDER BY embedding <=> q)
                                               - 'flat' : POST query vector to
                                                 tools/flatSearch.py (stdlib+
                                                 numpy cosine top-k over
                                                 vectors.bin + meta.jsonl)
                                             3. bounded card-shaped results
```

`public/php/config.ini.example` gains `[EMBED]` (url/model/key, bge-m3 via
Ollama or IONOS) and `[SEARCH]` (backend: `pg`/`flat`, DSN or the flat
service URL). The flat backend is the owner's lighter path for smaller
catalogues (ka-tp ≈3.4k rows verified); govdata-scale (≈550 MB harvest)
builds chunked and is documented, not a v1 gate. No new browser/npm
dependencies — numpy/python live in ops tooling only.

*Alternative considered:* client-side quantized index (earlier leaning) —
superseded: the owner has verified server backends and prefers them;
client-side search would also re-expose corpus download size.

### D7 — Pane: bottom drawer in the workpane
`src/components/agent/AgentPane.vue` — collapsible drawer docked at the
bottom of the workpane (Vuestic components only, i18n via prompts JSON +
the existing i18n): scrollable message list (typed payloads), input,
send, undo button, mode chip (direct/review via `UserStore.expert`), model
+ tier badge (`UserStore` role / config probe). Mobile (>breakpoint) keeps
the existing route/modal pattern the spec requires. Disabled state when no
server/provider configured ("noServer" text from JSON), leaving the
workbench untouched.

### D8 — Failure and budget surfaces
No provider configured/reachable → disabled/degradation chip + retry.
Backend error mid-run → surfaced as chat message; journal untouched
(partial agent stages never write without approval, so "half-configured"
cannot happen from a failed run). Step/token caps from prompts JSON config.

## Risks / Trade-offs

- [Small-model JSON adherence] → strict client validation, one repair
  round with the parse error, then honest plain-text failure; card shapes
  are small and fixed.
- [Tool-result blow-up in history] → bounded digests (≤5 rows, catalog
  digest, search rows cap) and a history-trim policy (`historyTurns` +
  drop oldest tool payloads beyond the cap).
- [Chokepoint instrumentation weight] → five recording calls in code that
  already centralises mutations; positions/`clearFlow` excluded to keep
  the timeline meaningful.
- [Portal API variance] → CKAN v3 `package_search`/`package_show` are
  stable across CKAN ≥2.8; per-portal base URL in config; proxy allow-list
  gates SSRF as in phase 05.
- [Embedding service dependency] → `[EMBED]` endpoint down means semantic
  search degrades to keyword (tool maps the failure to a bounded message);
  the keyword backend never depends on it.
- [Flat-backend memory] → brute-force is bounded to small/medium corpora
  (owner guidance); pgvector is the scale path (HNSW).
- [Undo restores data online-ness] → full PubStore snapshot per removal;
  cost is memory (bounded by ≤5-row previews not applying — snapshots keep
  full node data; acceptable for session-scoped journal, noted).
- [Review/direct UX confusion] → one mode chip, default interactive;
  single-op direct only when the assistant's reply needs no plan card.

## Migration Plan

1. Proxy + config template (works with curl tests) — no app change yet.
2. Journal at chokepoints + undo (works without the agent; benefits the
   app alone), with unit tests.
3. `designOps` + tool registry + prompts JSON + chat/loop service (headless
   testable: tool validation, JSON fallback, caps).
4. Vector dataset search: `[EMBED]`/`[SEARCH]` config, index builder,
   `agentSearch.php` + flat service, verified on the ka-tp sample.
5. Pane UI (drawer, cards, traces, badges) + WorkPage/WorkFlow slot.

Rollback is per-step revert; the pane is additive and serverless-safe.
No server data migration; config template committed, runtime ignored.

## Open Questions

- Non-CKAN portals: the harvest/index format assumes CKAN-shaped rows;
  mapping other portal exports is a follow-up if a deployment needs one.
