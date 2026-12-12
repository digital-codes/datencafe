# Proposal

> Draft prepared in the split-08 explore session (2026-12-11), grounded in
> the umbrella plan (`docs/change-breakdown.md` phase 08, umbrella tasks
> 11.1–11.10, design D14), the `agent-assistant` umbrella spec, reference
> plumbing (`analysis/rag_demo` chat proxy, `riski` request-thread notes)
> and the phase-07 design-exchange outcomes (validated 0.8 documents).
> Exploration outcomes: interactive staged build flow, single change
> journal with undo-by-step, prompts loaded from locale JSON files, thin
> stateless proxy. Design/tasks follow in the normal propose flow after
> the owner decisions listed at the end.

## Why

Phase 08 of the datencafe modernization (agent assistant): datencafe is a
teaching tool, so the agent must not be a black box that edits the design —
learners should see and steer every step of how a pipeline is built from a
topic, a dataset search and a plan. The building blocks exist: the rag_demo
PHP chat proxy (token/tier config, model routing) covers auth and keys but
is single-shot (no message history/follow-ups); the phase-05 decision set
the proxy trend as stateless with sealed per-request state; phase 07 gave
every node a validated document contract (`validateDesign`, specs per node,
topological import) so agent-made graphs can be checked the same way as
hand-made ones. This phase assembles them into an assistant that explores
open-data portals (CKAN), proposes datasets and plans, and builds the design
through the app's validated node paths — with the user in the loop at every
content decision.

## What Changes

- **Chat pane in the workpane** (desktop: collapsible bottom-docked drawer
  with scrollable message list, input, model/tier badge and mode chip;
  mobile: own route/modal) sharing the pipeline state. Agent identification
  per pane (model name from config, tier).
- **Interactive build flow** (the spec's core change vs the umbrella's
  plain tool-loop): multi-step requests run as staged turns —
  search → scope → plan → build → review — where the agent presents
  results as choice cards (dataset candidates with license/format/resource,
  one recommended and explained) and plan cards (numbered, validated steps
  naming real columns), and the user chooses before any write. Single
  trivial operations may still be applied directly. The advanced setting
  (`UserStore.expert`) can additionally require per-step review.
  Essentially the review change-set machinery is promoted to the default
  path for builds; every executed write and every tool call appears as a
  collapsible trace entry in the chat (educational transparency).
- **Tool set** (client-side loop, one validated action per step):
  read `getCatalog()` (compact node-type/option digest from
  `nodeTypes.json`), `getState()` (nodes, options, edges, per-node `specs`
  from phase 07), `getPreview(nodeId)` (≤5 rows), `peek_dataset(url)`
  (first rows + inferred dtypes of a candidate resource via the existing
  `testFetch`/`xlsxReader`/`csvParse` stack — before any node exists);
  write `addNode/configureNode/connectNode/removeNode` (validated
  `nodeFactory`/`configure`/`msgOn` paths). CKAN discovery tools:
  `search_datasets(query, {tags?, rows?})` (CKAN `package_search` —
  Solr full-text/fuzzy) and `get_dataset(id)` (`package_show` → resources
  → load nodes); datasets become `loadcsv`/`loadexcel`/`loadgeo` nodes.
- **Single change journal with undo-by-step**: all design modifications —
  agent *and* manual (toolbar add, ctx-menu remove, drag-edge connect,
  popover configure) — are traced in one ordered timeline at the existing
  WorkFlow chokepoints, each entry labelled by actor. An undo button (and
  "revert/modify" chat commands) pops trace entries in reverse order and
  applies captured inverses (incl. provider-item snapshots so re-add does
  not refetch offline). Positions are not journaled; `loadFlow` imports
  become snapshot entries; `clearFlow` stays outside the journal.
- **Thin stateless proxy** (`/php/agentChat.php`, adapted from rag_demo):
  reuses JWT login + config.ini tier/multi-model routing; the one
  functional change is accepting a **messages array** per request so the
  client sends the (client-trimmed) conversation — history and follow-ups
  live client-side, the proxy holds keys and enforces tiers only.
  Supports native tool-calling backends and a strict-JSON action fallback
  (validated per step).
- **All prompts from JSON**: committed locale files
  (`src/assets/agent/prompts.{de,en}.json`) carry the system prompt, the
  per-stage scripts (search/scope/plan/build/review), tool one-liners and
  card shapes; code holds only the loader and the tool implementations
  keyed by name. Nothing prompt-related verbatim in code.
- **Dataset discovery** over CKAN portals with two backends behind one
  tool (`search_datasets`): CKAN `package_search` full-text/fuzzy, and —
  owner-verified (2026-12-11) — server-side **semantic vector search** over
  pre-harvested catalogue rows (BGE-M3-style embeddings via local Ollama or
  hosted IONOS; backend `pgvector` on Postgres or `numpy` brute-force for
  smaller corpora), wired through the phase-05 direct→proxy transport.
  The offline index builder runs on a harvested CSV (`items1-*.csv` shape:
  ka-tp ≈3.4k rows verified; govdata ≈550 MB builds chunked).
  Datasets become `loadcsv`/`loadexcel`/`loadgeo` nodes. The curated
  `datasets.template.json` (committed, filled per deployment) seeds
  recommendations.

## Capabilities

### New Capabilities
- `agent-assistant`: requirements below (adapted from umbrella
  `agent-assistant/spec.md`): chat surface, provider/tiers, prompts from
  JSON, graph-aware reading, dataset/operation recommendations (CKAN
  tools), interactive build flow (present → choose → confirm), editing via
  validated paths, write policy (interactive by default for builds, direct
  for single ops, expert review), single change journal + undo-by-step,
  history/revert, bounded context/budget, UI locale.

### Modified Capabilities
<!-- None — design-exchange (07) is used, not modified: agent-made graphs
     go through the validated node paths; generated full documents would be
     checked with validateDesign but emitted-through-tools is the plan. -->

## Impact

- **datencafe**: new `src/components/agent/` pane components + Popover
  message cards; `src/services/agentTools.ts` (registry + JSON prompts
  loader), chat/history store (Pinia), `WorkFlow.vue` chokepoint hooks +
  agent-pane slot; `nodeTypes.json` digest helper; `datasets.template.json`;
  config `php/agentChat.php` + `config.ini.example` (git-ignored runtime),
  and `php/config.php` allow-list entries for the configured CKAN portals.
- **Vector search (server-side, owner-verified)**: `public/php/
  agentSearch.php` (JWT-gated; embeds the query via the configured
  BGE-M3 endpoint, then pgvector or flat backend), `tools/agentIndex.py`
  (offline harvest → embeddings → pgvector upserts / flat store),
  `tools/flatSearch.py` (stdlib+numpy cosine top-k service); browser and
  npm dependency set unchanged.
- **Companion/reference**: `analysis/rag_demo` stays untouched (copied
  code); no new npm dependencies; no ML dependency changes (split-06 owns
  tfjs removal and thereby the tfjs-node security debt — see its proposal).
- Serverless mode: the app remains fully usable without a server (assistant
  unavailable with a clear disabled state) — the static-site constraint is
  not weakened.

## Owner decisions this phase owes (design session)

- ~~CKAN transport~~ **resolved (2026-12-11)**: not all CKAN portals have
  CORS enabled; discovery tools ride the existing proxy stack (phase-05
  direct-then-proxy pattern, allow-list extended with the portal
  endpoints). Design decides the exact retry order per portal config.
- ~~Vector search~~ **resolved (2026-12-11)**: shipped server-side behind
  the `search_datasets` tool with owner-verified infrastructure —
  embeddings by **BGE-M3** (local Ollama or hosted IONOS), backend either
  **Postgres+pgvector** or **python/numpy brute-force** for smaller
  datasets (ka-tp ≈3.4k rows as verification corpus; govdata ≈550 MB
  builds chunked). See design D6.
- Mistral Small (3/MoE) as the reference model — config-only; tier mapping
  (any → local Ollama, user → remote) decides at deploy time.

## Out of scope

- MCP servers (tool manifests are shaped MCP-compatible so a later lift is
  possible), model hosting/LLM ops, prompt hosting UI, voice, autosave of
  journal history across reloads, redesign of the workspace layout beyond
  the agent pane slot, tfjs/security-debt items (split-06), design-exchange
  changes (07).
