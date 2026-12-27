# Tasks: decouple-agent-and-search

## 1. Backend: anonymous public search path

- [x] 1.1 `agentSearch.php`: make the JWT gate conditional — missing/invalid
      credentials serve the search contract anonymously; valid JWT keeps the
      current behavior byte-identically (verified: `php -l` clean AND a curl
      probe without Authorization answers 200 with the full shape, with a
      malformed JWT answers 200, and authorized requests stay unchanged)
- [x] 1.2 Anonymous rows cap: read `[SEARCH] anonRowsCap` (default from
      generated constants `S_DATA_SEARCH_ANON_ROWS_CAP = 25`, added to
      `tools/constants/sharedConstants.json` + `npm run constants:gen`);
      capped anonymous answers carry an explicit `rowsCap` note; authorized
      answers carry none (verified: curl `rows=1&rows2...` probe with rows 50
      anonymous -> <= cap rows + note; authorized probe unchanged)
- [x] 1.3 `public/php/config.ini.example` `[SEARCH]` gains `anonRowsCap`
      with a comment (deployment knob; dist copy synced if present)
      (verified: example parse + `php -l`)
- [x] 1.4 Guard sanity: anonymous still validates facet bodies (400 before
      embedding work) and the other endpoints (agentChat, corsProxy,
      genesis) still 401 anonymous (verified: curl matrix in the php -S
      sandbox)
- [x] 1.5 Hourly embedding limit. Enforce number of embedding requests for all clients  to stay below threshold defined in config.ini. 
      Default to 100 per hour if not set.
- [x] 1.6 Allow logged-in clients (valid jwt) to use unlimited embedding calls.


## 2. Client: shared selection store + anonymous search

- [x] 2.1 `src/services/standaloneSearch.ts`: reactive store with query,
      fetch (anonymous agentSearch variant of `callAgentSearch` without
      UserStore import), client-side grouping of resource rows into
      datasets (constants `S_DATA_STANDALONE_FETCH_ROWS = 60`,
      `S_DATA_STANDALONE_LIST_ROWS = 20` via constants codegen), checked
      keys, `DatasetSelection[]`; new consts by `npm run constants:gen`
      (verified: vitest store tests — grouping, cap, drop-rules, tray)
- [x] 2.2 Honest bounds: <= 20 listed datasets, zero-match message state,
      `rowsCap` note surfaced as a list note (verified: vitest pins)
- [x] 2.3 Locale keys `standaloneSearch.*` de/en (query placeholder, search
      button, select hint, empty state, rows-cap note, picker labels)
      (verified: en/de key parity test or pinned keys)

## 3. Lock bridge v2 (shared selection contract)

- [x] 3.1 Agent store: `DatasetLock` gains per-dataset entries
      (`datasets` with cached envelopes); primary id/portal/title +
      flattened `urls`; single-dataset selections represented as a
      1-entry list; existing single-lock behavior preserved
      (verified: vitest — legacy lock shape tests still green)
- [x] 3.2 `agentTools.ts`: `get_dataset` serve path matches ANY locked
      dataset against its per-dataset envelope (foreign -> existing
      refusal note); `search_datasets` refusal note names the selection
      (count + portals); flattened url set feeds the coverage gate
      (verified: vitest discoveryLock tests extended to the selection
      contract: serve, foreign refusal, refusal wording, coverage union)
- [x] 3.3 Pane-session reset clears the shared selection too, the search
      surface tray clears with it (existing `reset()` extension point)
      (verified: vitest reset pins)

## 4. Search surface UI (desktop + mobile)

- [x] 4.1 New search component (query field, tray of checked datasets,
      result list rows: portal-shortcut chip + ellipsized title +
      ellipsized notes, checkboxes) on the Vuestic-free popover idiom
      with `stick-to-edges` containment; plain CSS with existing
      `--dc-*` tokens, no px literals outside them (verified: vitest
      component render test for row/tray/empty-state + caps)
- [x] 4.2 Toolbar entries: desktop icon row (`WorkFlow.vue` `.toolbar`)
      + compact mobile row (`.toolbar-sm`) open the surface; icon uses
      an existing asset style (verified: CDP smoke — click opens on
      desktop; touch opens on 375px emulation)
- [x] 4.3 Mobile sheet containment: edge-attached, height-capped, touch-
      sized rows, no horizontal scroll at 375px portrait (verified: CDP
      mobile smoke screenshot + overflow assertions)
- [x] 4.4 Empty-selection hint (persistent footer "nichts ausgewählt —
      neuen Suchbegriff suchen") and zero-result suggestion state
      (verified: vitest render pins)
- [x] 4.5 Info option: Enable full title, name, notes_description, portal and 
      url preview via *info* button per search result

## 5. Resource picker -> loader nodes

- [x] 5.1 Picker component: fetch `packages: [name]` over the anonymous
      path, rows with name/type badge (mimetype-> loader mapping via
      existing `isStructuredMime` vocabulary)/ellipsized url; unknown
      types uncheckable (verified: vitest — mapping, disabled state)
- [x] 5.2 Confirm creates one typed loader node per checked resource via
      the `createFlowNode` seam (actor "user"), url option pre-filled,
      no auto-wiring (verified: vitest node-creation contract + one CDP
      desktop smoke creating 2 loaders from a real corpus pick)
- [x] 5.3 Picker reachable from selected dataset rows without any agent
      session or login (verified: CDP smoke logged-out state)

## 6. Docs + deps wiring + gates

- [x] 6.1 Constants + codegen pass (`npm run constants:gen`), dist/php
      copies synced (verified: TS/PHP gen diff empty on rerun)
- [x] 6.2 Docs: `docs/agent-assistant.md` discovery-lock section gains
      the standalone-selection source; README search section notes the
      login-free surface (verified: docs crosscheck — no stale
      "login required" search claims)
- [x] 6.3 Full gates: `npx vue-tsc --noEmit` clean, `npx vitest run`
      green (all existing + new tests), `php -l` on touched php files
      (verified: command output in session log)
- [x] 6.4 Live verification round: anonymous agentSearch curl (200 + cap
      note), logged-out browser CDP pass (search -> select -> close ->
      agent pane shows lock -> picker builds loaders), mobile 375px pass
      (verified: session evidence, screenshot)

## Workflow follow-up

- Owner review of the change artifacts before apply.
- Deploy follow-up: production server config untouched except noted
  `[SEARCH] anonRowsCap` default; `agentSearch.php` + frontend rebuild
  travel with the next deploy.
