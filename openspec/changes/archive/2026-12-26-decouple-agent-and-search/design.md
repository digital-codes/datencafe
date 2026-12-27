# Design: decouple-agent-and-search

## Context

Search today is a tool of the agent loop: `agentTools.ts callAgentSearch`
posts to the JWT-gated `public/php/agentSearch.php` (hybrid pgvector +
pg_trgm corpus search, Postgres-only), results flow into the model, and
the only result-selection UI is the agent's discovery-lock chip
(agent.ts `DatasetLock`, bridge `setDiscoveryLock` in agentTools.ts:870).
The router has no login guard — the JWT gates only the `/php` layer. See
proposal.md for the motivation and the owner Q&A decisions: public path
in `agentSearch.php` (not a separate endpoint), resource picker per
dataset, selection IS the agent's discovery lock.

## Goals / Non-Goals

- Goals: search usable logged-out with zero model involvement; one
  shared selection store feeding BOTH the picker-created loader nodes and
  the agent's existing lock machinery; mobile-first containment; honest
  bounds (20 datasets, anonymous cap).
- Non-Goals: not touching agent tools/recipes (the model keeps its own
  search); no live portals/genesis in the standalone surface (corpus
  only); no new loader behavior; no account/permission system.

## Decisions

1. **Public path inside `agentSearch.php` (owner decision)** — the JWT
   gate becomes conditional: a request WITHOUT valid credentials is
   served as an anonymous SEARCH-only request (same endpoint, same
   contract, facet validation unchanged); a malformed/expired JWT falls
   back to anonymous instead of 401 (the client never needs to
   distinguish). 401s disappear only on this endpoint; all others stay
   strict. Alternatives rejected: separate `datasetSearch.php`
   (duplicated contract + codegen drift risk); keyword-only anonymous
   (owner chose the full hybrid). Abuse stance: the endpoint exposes
   corpus metadata only, spends embedding calls per query — bounded by
   the anonymous rows cap plus the deployment's existing proxy
   rate-limiting; the embedding cost concern is recorded as a risk.

2. **Anonymous rows cap** — `[SEARCH] anonRowsCap` (config example,
   default from `sharedConstants.json dataset.searchAnonRowsCap = 25`);
   the response note `rowsCap` states the bound. Authorized requests are
   untouched (no note, page bounds as today). The cap protects the
   embedding/DB spend, not secrecy: corpus metadata is public data.

3. **Resource-row grouping to datasets (client-side)** — the corpus is
   resource-grained; the standalone search fetches
   `rows = DATASET_STANDALONE_FETCH_ROWS = 60` resource rows and groups
   by `package` client-side, listing at most
   `DATASET_STANDALONE_LIST_ROWS = 20` datasets (first row's title +
   notes represent the package; groups lacking title AND description are
   dropped). Rationale: zero backend change for list semantics; 60 rows
   over ~9,970 packages keeps the top-20 fill reliable for
   portal-mixed corpora. If a deployment's corpus skews resource-heavy
   so <20 groups appear, the list states the honest count.

4. **One shared selection store** — new `src/services/standaloneSearch.ts`
   (module-scoped reactive store, the searchFilters pattern): query
   state, result list, checked dataset keys (`portal|package`),
   `DatasetSelection[]` list with grouped resources. BOTH surfaces read
   it; the agent pane and the standalone tray are views. Single-store
   avoids dual-source-of-truth drift between tray and lock.

5. **Lock generalization (bridge v2)** — agent.ts `DatasetLock` gains
   `datasets: DatasetResource[][]`-shaped entries (one per selected
   dataset, each with its rebuilt `get_dataset`-style envelope cached at
   lock time); `id/portal/title` become the PRIMARY (first) dataset's
   fields for compact pane display; `urls` = flattened union across the
   selection. The discovery-lock bridge (agentTools.ts:870) keeps its
   shape but its `urls`/`envelope` now cover the whole selection;
   `get_dataset` serving matches the requested dataset against the
   per-dataset entries (foreign id -> the existing `discoveryLocked`
   foreign refusal note). All existing guard paths (run-start unlock,
   refusal note, coverage binding) work on the flattened set unchanged —
   minimal migration, agent-side code changes stay small.

6. **Resource picker and loader creation** — the picker fetches the
   package's full resource set with another anonymous search call
   (`packages: [name]` facet, `rows: dataset page cap`), lists each
   resource (name, type badge from `mimetype`, ellipsized url), and
   computes the loader class with the existing `isStructuredMime`/
   mimetype mapping (csv/json/geojson/xlsx/txt; anything else listed but
   not checkable). Confirm -> `createFlowNode(nodeType, "user")` per
   checked resource (the same seam the toolbar and the agent addNode
   use, WorkFlow.vue:1445), no auto-wiring: loaders are left disconnected
   exactly like manual toolbar builds. Nodes without a configured url
   would be inert, so the picker also pre-fills the url option at
   creation (same currents the loader's URL path sets).

7. **Search surface UI** — one component pair (search popover/sheet +
   resource picker) built on the existing popover idiom: Vuestic
   dropdown-free custom component, `stick-to-edges` containment
   (mobile-shell pattern), `NodesPopover` max-width idiom for desktop.
   Toolbar: desk row icon (WorkFlow.vue `.toolbar`) + `.toolbar-sm`
   compact row; i18n keys `standaloneSearch.*` (de/en); rows are plain
   CSS (named-constants rule: no new px literals outside theme tokens —
   layout uses the existing `--dc-*` spacing tokens).

8. **Empty states** — after a zero-result search: honest note + suggestion
   chip that re-focuses the query field. Closing with an empty tray: the
   surface's footer keeps a persistent "nichts ausgewählt — neuen
   Suchbegriff suchen" hint (locale-aware); the toolbar icon gets no
   badge logic (no state pollution).

## Risks / Trade-offs

- [Public endpoint spends embeddings per anonymous query] -> rows cap
  bounds result synthesis only (embedding is 1 call per query); the
  deployment's proxy layer stays the rate-limiting point (documented);
  if abuse appears, `[SEARCH] anonRowsCap` can drop or the path can be
  switched off server-side (one fail-fast branch).
- [Grouping heuristic: first-row title may be a resource title] ->
  packages in the corpus share dataset-level title/notes metadata; the
  P90 case is exact. A mismatched title is cosmetic only.
- [60-row fetch may under-fill 20 datasets when corpora have huge
  packages] -> honest count display; a follow-up can add server-side
  dataset grouping via agents (facet `packages` already exists).
- [Lock v2 widens refusal semantics for existing single-lock users] ->
  v1 lock: a single-dataset selection is expressed as a 1-entry
  `datasets` array; all original scenarios run over the same flattened
  URLs, so existing behavior is preserved (unit-pinned).

## Migration Plan

Additive: new endpoint branch, new store, new components, extended lock
interface (structurally compatible). No data migration. Deployment =
new PHP (agentSearch.php, generatedConstants.php) + frontend rebuild.
Rollback = redeploy previous dist/php + static bundle; the lock v2 JSON
never persists outside the running session (designs/stories do not store
locks), so downgrades are safe.

## Open Questions

None — owner Q&A covered access model, picker semantics, agent linkage.
