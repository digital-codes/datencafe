# Design

## Context

- `clearFlow()` (WorkFlow.vue:1783) resets canvas, dag, providers,
  journal and `userStore.resetAgentTasks()` but never the agent store;
  `initFlow` (design import + story start) runs after a `clearFlow` with
  the same gap. The agent store (`useAgent`, agent.ts) has a `reset()`
  (messages/plan/stepBudget/lastError/proxyState) plus a stop path; the
  pane trace/undo/plan UI all read `agent.messages`, so clearing the
  messages clears the chips.
- The chip area (AgentPane.vue 302-386) renders four stacked `fgroup`
  rows: live toggle, live format chips (≤10, res_format labels),
  live org chips (≤10), DB portal facet (all + portal value list),
  locations, groups, reset. `searchFilters.ts` holds `portal`, the
  `live` boolean, `formats`, `orgs`, locations, groups; agentTools'
  `mergeChipFilters` merges them into search calls (explicit tool args
  win).
- Genesis is dispatched by portal TYPE (`search_datasets`
  `portal: "genesis"`, portal registry entry type "genesis"); GovData
  live rides `live: true; formats: [...]` (fq with the verified
  res_format EU-authority URI mapping). DB results carry a mimetype
  string per row; govdata facet counts use the URI form.

## Goals / Non-Goals

- Goals: one conversation lifecycle rule (design in = pane session in);
  a chip row of at most scope chips + structured chip + reset plus the
  kept location/group rows; deterministic scoping with no tool-argument
  breakage; loader-backed kinds as a single constant.
- Non-Goals: server-side DB mimetype filtering; govdata facet-count
  persistence; pane layout beyond the chip rows; genesis search
  behaviour; new loaders.

## Decisions

1. **Reset hook placement.** Call the reset from `clearFlow()` and from
   the import success path (the `initFlow` callers: JSON upload and
   story start) in WorkFlow.vue — the two operations that actually
   replace a design. Reset sequence: `agent.stop()` semantics when
   `running` (abort the controller, await settled), then
   `agent.reset()` (messages, plan cards, write gate), then
   `searchFilters.clear()`, then let the store `greeted` flip back so
   the pane greets afresh. Agent-side writes (`addNode`,
   `configureNode`, `connectNode`, `removeNode`, `revertDesign`) go
   through WorkFlow agent actions WITHOUT touching the reset — the
   default `resetJournal`/journal path stays as-is.
2. **Scope replaces the live boolean.** `searchFilters.state` gains
   `scope: "db" | "govdata" | "genesis"` (default "db"); `live` becomes
   derived-or-kept for merge compatibility, `formats`/`orgs` stay in the
   store for tool arguments but lose their pane chips.
   `mergeChipFilters` unchanged for govdata/genesis; the DB path keeps
   ignoring live/formats. Structured: new boolean state field +
   `active()` surfacing `structured?: true` through the established
   merge contract.
3. **Structured kind constant.** One constant `STRUCTURED_FORMATS =
   ["csv", "json", "geojson", "xlsx"]` exported from `searchFilters.ts`
   (single source; WFS joins it later beside the future loader). GovData
   fq: OR-union of the authority URIs from the existing label→URI map
   per kind. DB: client-side post-filter — normalize the row mimetype
   (lowercase) and match by inclusion of the kind token; the chat
   context anchor states the active structured filter (bounded line).
   Genesis: the chip renders as active-possible but shows its
   no-effect state (tooltip) — no filtering.
4. **Chip composition.** The scope row renders 3 kategorie chips
   (single-select, "Portal (aus Datenbank)" preselected) + the
   structured chip + reset chip; locations/groups rows keep their
   counts and injection behaviour. Locale keys: new
   `searchFilters.scopeDb/scopeGovdata/scopeGenesis/structured/
   structuredHint`; the removed facet rows drop their keys from use
   (format/org keys stay for tool-arg docs).
5. **Pane state after reset.** The pane's live-facet cache refs reset
   naturally with the scope chips (they disappear); no extra pane
   store changes beyond reading the new scope field.

## Migration Order

1. `searchFilters.ts` scope/structured state + constant + clear() (single
   file keeps the no-import-cycle rule).
2. `agentTools.ts` merge: structured mapping per scope (govdata fq
   union, db post-filter, genesis no-op) — the genesis guard stays.
3. `AgentPane.vue` chip rows replaced; locale de/en keys.
4. `WorkFlow.vue` reset sequence in clearFlow + import paths.
5. Tests: chip payload/mapping updates (facet contract tests,
   livesearch tests) + new agent-reset tests (store-level: run abort +
   empty conversation) + filters unit tests for scope mapping.
6. Specs sync: agent-assistant MODIFIED "Filter chips in the agent pane"
   + ADDED session-lifecycle requirement; dataset-search ADDED
   structured-scope-chip requirement.

Dependencies added/removed: none (vue reactivity only).

## Risks / Trade-offs

- DB client-side mimetype narrowing trades completeness for simplicity:
  the bounded DB request is fetched, then filtered — a page can lose
  most rows to pdf results. Accepted for the teaching context; the
  honest filter echo keeps it observable. Server-side narrowing is a
  documented future step if corpus results prove too sparse.
- Resetting during an in-flight agent run aborts the run; the aborted
  turn's trace row is dropped with the conversation (design replacement
  justifies losing it — the wire request may still complete server-side,
  harmless because the reply lands in a cleared store's new ids).
- Genesis chip semantics (no-op filter) could confuse — mitigated by the
  tooltip + the context anchor naming the scope, matching destatis'
  table-only reality.
