# Proposal: decouple-agent-and-search

## Why

Dataset search is currently reachable only by driving the assistant: the
search endpoint is JWT-gated, the query rides the agent loop, and the
result selection (discovery lock) exists only inside an agent session. A
learner who just wants to find and load data cannot search without login,
without a model, and without the pane. Search must become an independent,
always-available surface that the agent can additionally consume.

## What Changes

- **Anonymous corpus search (backend)**: `agentSearch.php` accepts
  search-only requests WITHOUT a valid JWT (public path); JWT-verified
  requests stay byte-identical. Anonymous answers are bounded by a
  deployment-configurable rows cap (default 25). All other endpoints
  (model relay, proxy, genesis) keep their JWT gate.
- **Standalone dataset search UI (client)**: a new search surface entered
  from the workspace toolbar (desktop icon row and mobile compact row):
  one query -> up to 20 dataset results rendered as a multi-select list
  (portal shortcut + title ellipsis, when present, + notes_description
  ellipsis), works without login and without any agent session — client
  component + backend only.
- **Shared selection contract**: selected datasets ARE the agent's
  discovery lock (same store): while a selection is locked, agent
  discovery searches are refused, locked dataset details are served
  cached, plan coverage binds to the locked resource set; the pane shows
  the locked selection with the existing controls; discarding in either
  surface clears the lock for both.
- **Resource picker -> loader nodes**: each selected dataset offers a
  resource picker (package-scoped, anonymous search call) and checked
  resources become loader nodes on the canvas (typed by mimetype:
  csv/json/geojson/xlsx/txt), created through the same node factory as
  toolbar and agent writes.
- **Honest empty state**: closing a search without selecting anything
  surfaces a "suggest a new search" hint (UI state; in the agent, the
  existing unlock/re-search flow applies).
- i18n de/en for all new UI text; mobile containment follows the
  established stick-to-edges / popover idiom.

Out of scope: the agent's own search tools and recipes stay unchanged;
live portals (govdata/destatis) and GENESIS stay outside the standalone
dialog (corpus scope only); the related-datasets endpoint is not exposed;
no changes to loaders themselves or to the offline no-server path (search
needs the same-origin PHP layer, like today).

## Capabilities

- New Capabilities:
  - `standalone-search` — the login-free dataset search surface: entry
    point, bounded result list, multi-select, shared selection, resource
    picker to loader nodes, empty-state behavior, mobile containment.
- Modified Capabilities:
  - `dataset-search` — anonymous public path on the search endpoint
    (JWT optional for search-only requests, anonymous rows bound).
  - `agent-assistant` — the discovery lock accepts the standalone
    selection as an additional, user-driven source (multi-dataset lock).

## Impact

- `public/php/agentSearch.php` — JWT gate becomes optional for search
  requests; anonymous rows cap; config example gains the cap knob.
- `src/services/agentTools.ts` — `callAgentSearch` gains an anonymous
  variant; the discovery-lock bridge generalizes from one dataset to the
  shared selection (dataset list).
- NEW `src/services/standaloneSearch.ts` — selection store + grouping +
  loader-type mapping.
- `src/components/WorkFlow.vue` (toolbar + toolbar-sm entries), NEW search
  + resource-picker components, `src/components/agent/AgentPane.vue`
  (locked-selection display from the shared store).
- `src/assets/agent/prompts.en.json` / `.de.json` — lock wording only
  (multi-dataset selection phrasing).
- Mobile: existing popover containment idioms; small-screen sheet layout.
- Tests: vitest (store/grouping/typing, lock bridge, component wiring),
  live curl smokes for the anonymous endpoint (php -l + curl),
  CDP mobile smoke.
- Named constants via `tools/constants/sharedConstants.json` ->
  `npm run constants:gen`.
