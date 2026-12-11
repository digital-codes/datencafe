# Agent assistant (phase 08)

The assistant is a chat pane in the workbench that reads the pipeline,
recommends datasets (keyword **and** semantic vector search over CKAN
portals) and edits the design step by step through the app's validated node
paths. Reference code: digital-codes/rag_demo (PHP chat relay) and
digital-codes/ragExample/search (vector service).

## Components

| piece | file |
|---|---|
| chat relay (keys, tiers) | `public/php/agentChat.php` |
| semantic dataset search | `public/php/agentSearch.php` |
| offline index builder | `tools/agentIndex.py` |
| flat vector backend | `tools/flatSearch.py` |
| tool registry (10 tools) | `src/services/agentTools.ts` |
| validated write/read seam | `src/services/designOps.ts` (sink registered by `WorkFlow.vue`) |
| chat store + tool loop | `src/services/agent.ts` |
| change journal / undo | `src/services/journal.ts` |
| prompts loader | `src/services/agentPrompts.ts` |
| prompt texts (de/en) | `src/assets/agent/prompts.{de,en}.json` |
| pane | `src/components/agent/AgentPane.vue` (slot: `src/views/WorkPage.vue`) |
| designed datasets template | `public/assets/datasets.template.json` |

## Proxy configuration

`public/php/config.ini.example` → copy to `public/php/config.ini`
(git-ignored). Fields:

- `[LOCAL]` — `url`, `model`, `key`, `timeout`: the shared local model used
  for tier **any**/**dummy** (behind a file lock so one slow Ollama serves
  serialized). Dev reference model: `nemotron-3-nano:4b`; production
  reference: Mistral Small 3. The timeout must cover the **first** call
  after idle (model load, ~90 s on slow CPUs).
- `[REMOTE]` — `url`, `model`, `key`, `timeout`: the default remote model
  for fully authenticated users (`role: user`). Named extras:
  `<id>.url/.model/.key/.tier` — the client asks by id, unknown ids or
  wrong tiers are refused server-side (never silently downgraded).
- `[LIMITS]` — `maxMessages`, `maxChars`, `maxTools` (server-side hard
  caps; the client applies a softer budget from the prompts JSON).
- `[EMBED]` — `url`, `model`, `key`, `timeout`: BGE-M3 endpoint for
  semantic search (Ollama `/api/embed` with `bge-m3`, or a hosted
  OpenAI-compatible `/v1/embeddings`).
- `[SEARCH]` — `backend` (`pg` with `dsn`, or `flat` with `flatUrl`).

Auth reuses the datencafe JWT (same `config.php` keys/jti mechanics as
`corsProxyExec2.php`, plus the role claim). The proxy is stateless: the
client sends the whole `messages` array per call, so follow-ups work with
zero server-side session state.

## Chat tool loop and stages

The loop is client-side (`services/agent.ts`); the page owns the graph.
Reads run freely; writes (`addNode`, `configureNode`, `connectNode`,
`removeNode`) are gated on an approved plan (or single direct ops).
Stages per prompts JSON: **search → scope → plan → build → review** — the
model presents dataset/plan cards and ends its turn; the user confirms;
each tool call appears as a trace chip. Tool manifests are MCP-shaped
(`{name, description, inputSchema}`) so they can be lifted to MCP servers
later without redesign.

Text-only backends: the client requests a strict-JSON action envelope one
call at a time (prompts key `jsonFallback`), validates, and uses one repair
round on malformed JSON.

## Vector search dataset setup

1. Configure `[EMBED]` in `config.ini` (e.g. Ollama with `bge-m3`).
2. Harvest CSV of the portal (the `items1-<portal>.csv` shape — one row per
   distribution: `package, group, title, notes, url, file, ...`).
3. Build the index:

   ```bash
   # flat backend (small/medium corpora — verified on ka-tp ≈3.4k rows)
   python3 tools/agentIndex.py --csv harvest.csv --portal ka-tp \
     --backend flat --out-dir /var/lib/datencafe/agent
   python3 tools/flatSearch.py -d /var/lib/datencafe/agent -p 9010   # run service
   ```
4. For govdata-scale harvests use `--backend pg --dsn pgsql:host=...;dbname=...`
   (creates `agent_index.sql` upserts; table + HNSW DDL in its header;
   requires the `pgvector` and `pdo_pgsql` extensions). Rows are streamed
   in chunks.
5. The `search_datasets` tool pins portals from
   `public/assets/datasets.template.json`; the client calls
   `agentSearch.php` for `semantic: true` and degrades to keyword search
   when the `[EMBED]` endpoint is down.

CKAN **keyword** search (`package_search`) rides the phase-05 transport:
direct fetch → `corsProxy` (hosts must be allow-listed in `config.php` —
see `config.php.example`).

## Journal and undo

Every design modification — agent *and* manual (toolbar add, ctx-menu
remove, drag-edge connect, popover configure, design import) — is recorded
in the change journal (`services/journal.ts`) with actor labels and a
captured inverse (removed nodes keep their store item and edges, so an
undo restore needs no network). Undo pops reverse order from the pane's
↩ button or via "revert ..." chat phrases; reversals are themselves journal
entries ("nothing discarded"). Positions are not journalled; `loadFlow`
imports are single snapshot entries; `clearFlow` resets the journal.

## Prompts

`src/assets/agent/prompts.de.json` layers over `prompts.en.json` (deep
merge, partial locales safe). Sections: `config` (budgets), `system`,
`stages`, `tools` (one-liners injected into the manifests), `cards`,
`texts` (labels, degradation). No prompt text is embedded in code (tested
in `tests/agentPrompts.test.ts`).

## Tests

```bash
npx vitest run tests/journal.test.ts       # journal + undo + offline restore
npx vitest run tests/agentTools.test.ts    # manifests, gating, invalid actions
npx vitest run tests/agentPrompts.test.ts  # locale contract, no-code-prompts
npx vitest run tests/agentDegradation.test.ts  # no-proxy degradation
npm test && npm run typecheck              # full suite
```
