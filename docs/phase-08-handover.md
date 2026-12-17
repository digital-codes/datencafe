# Hand-over: agent assistant (phase 08) — next session

Written 2026-12-12 after the live-test hardening round. All work is
committed on the datencafe fork (`main` @ `fc5fcfd`) and mirrored to
`~/repos/remotes/*.git`. Updated 2026-12-12 after repo consolidation:
all six repos (this workspace incl., datencafe, dfLib, dfConverters,
dataPipes, xlsxReader) work on `main`; GitHub `origin` fully pushed —
datencafe `main` @ `fc5fcfd` (clean ff from `770c01e`) plus phase
branches `split-01-shell-and-mobile`, `split-02-data-engine` (dfLib,
dfConverters), `split-04-graph-editor` (dataPipes), all at tips
identical to `main`. The OpenSpec root and planning docs moved 2026-12-12
from the separate planning workspace (`~/projects/datencafe-upgrade`,
retained as a frozen local archive) into this repo — planning and
hand-over now live here on `main`.

## State of the change

- `split-08-agent-assistant`: proposal/spec/design/tasks complete and
  applied (15/15), plus five live-test hardening rounds beyond the task
  list (all committed as split-08 fix commits).
- Full suite: **156 tests / 20 files green**, vue-tsc clean, bundle
  1472 kB WorkFlow + 4.7 kB AgentPane (lazy). Real-API suite exists:
  `tests/realProvider.test.ts` (env `AGENT_API_BASE`, `AGENT_TEST_MODEL`,
  `AGENT_API_TEST_FORCE=1`).
- Deployed test env (other machine): php on :9000 serving `dist/` + php —
  the client goes same-origin when the browser URL host is NOT
  `localhost`; `DEVPROXY:9000` is only the vite-dev localhost fallback.
- Web bundle for deployment (note for future sessions, 2026-12-12): run
  `npm run bundle` from the repo root — it builds AND zips in one step
  (fresh archive, `dist/` prefix preserved, ~880 files incl. `dist/php/`
  + composer lock + both `.htaccess`, php `vendor/` EXCLUDED). Result:
  repo-root `datencafe-web-dist.zip` (git-ignored, ~16 MB). Deploy =
  unzip onto the php-served web root; runtime secrets (`config.ini`,
  `access.ini`, `users.csv`, `*.pem`) stay out of it and are deny-listed
  by `dist/php/.htaccess`; recreate `public/php/vendor` with
  `composer install` before php smoke tests.

## What works (verified live)

- Chat loop: native tool_calls (nemotron), tagged tool calls
  (`<toolcall>`), fenced/bare JSON, prose-chatter JSON — extracted and
  executed; unusable calls → 2 repair rounds → honest `modelNoise` stop
  (budget message only for real step caps).
- Tool-refusal retry: HTTP-400-tool-refusing models (granite4.2, llama.cpp
  without templates) automatically continue without tools.
- Journal + undo-by-step incl. manual edits; budget trimming instead of
  budget stop (the stale-history wedge is fixed).
- Auth: `accessLib.php` (basedir.txt + access.ini + users.csv
  name/bcrypt/role/minutes; basedir-first resolution); FORCECHECK verified.
- `[DEBUG]` file logging: requests/responses/queries + client
  `debugStatus` (nodes/edges/configs, no data) — file must live outside
  the web root (enforced).
- Vector search: keyword path live; semantic path verified against real
  Ollama BGE-M3 (/v1/embeddings) + flat backend (ka-tp sample). The flat
  backend is since replaced by the PostgreSQL hybrid search
  (pgvector+pg_trgm, owner review 2026-12-15 — see phase-08-notes).

## Known limits / open items for the next session

1. **Small-model quality is the bottleneck** (no good results with
   nemotron-mini/granite-4b on CPU): tool-capable models (Mistral Small,
   bigger granite/qwen with tool templates) or the hosted IONOS endpoint
   are the practical path; the client-side repair/extraction layers are
   finished but cannot compensate for model ability.
2. **Cross-port deployments** (app on :80, php on :9000) need a
   configurable client proxy base — small follow-up change, not specced.
3. Plan-card UX and the two review-mode refinements (`UserStore.expert`
   per-step review) are implemented but not yet exercised live — first
   thing to test with a tool-capable model.
4. One intermittent timing flake in the full parallel test suite (green on
   rerun) predates phase 08 — worth isolating before phase 09.
5. Security debt (tfjs-node chain) intentionally parked in `split-06`.
6. RESOLVED 2026-12-12: `origin` push complete — datencafe `main` (clean
   ff) and the phase branches of all companion libs are on GitHub, all
   identical to local `main`; mirrors in sync.
7. NOTED 2026-12-12 (explorer session, owner deferred): **agent recipes /
   "skills" as a future change** — not a migration away from the tool loop,
   but a knowledge layer on top: committed de/en recipe JSON (curated
   procedures) behind two bounded read tools
   (`list_recipes`/`get_recipe`) so models pull a recipe only when the
   task matches; helps small models (explicit sequences shrink the
   decision space), larger models benefit more. PARTLY STARTED the same
   day (owner request): first node `selvalues` ("Gruppenwerte auswählen" —
   distinct values of one column as the data-class list) + the
   `filter-by-data-class` recipe + both read tools; more recipes only
   when verified live.
8. RESOLVED 2026-12-12 (live-test hardening round 2): basedir-first
   auth/config resolution (config.php removed, access.ini [PROXY]
   allow-list), login always via users.csv (localhost demo bypass gone),
   logout in the TitleBar user menu, `configureNode` width-contract fix
   with self-correcting errors, wire state-anchor against id drift,
   consecutive tool-error stop (3) — see commits `4287042`..`768c9bd`.
9. RESOLVED 2026-12-12 (hardening round 3): node knowledge for the model —
   real de/en info texts in `nodeTypes.json`, `getCatalog` digest with
   label/info/input ports (configurability matrix in
   `docs/agent-assistant.md`: static-option nodes, schema-built options
   after connect, never-configurable tableplot/addrows), multi-candidate
   search stage; selvalues node + SelectRows optional port B +
   filter-by-data-class recipe (round 3 commits `fa982dd`..`71a6ae8`).
10. RESOLVED 2026-12-12 (`agent-revert-chat` change, applied): the last
    archived-spec gap is closed — chat reverts run through the new
    `revertDesign` write tool (gate + trace parity, honest bounded
    refusals); `journal.undoSteps` returns labels/actors/refusal. Agent
    tuning stays the explicit next change, not part of this one.
11. HARDENING round 4 (2026-12-12, live tests): the catalog digest
    (label+info) exceeded the tool-result cap → identical getCatalog
    re-calls burned the whole budget ("ich halte hier an"). Fixes: catalog
    info bounded (boundCatalogInfo, 100 chars), result/wire caps raised
    (6000/4000 flat), ONE-action-per-turn salvo cap (protocol-safe skips),
    deterministic-read repeat guard, "random-demo-with-trend" recipe
    (trend = linregress node, needs TWO numeric columns; the silent
    cols<2 skip now logs a visible hint and marks the node unconfigured);
    config popovers show the node type head line
    („label (classname) · group") above the settings for all nodes.
    Recipe #3 "dataset-stats-table": datainfo (Datenbeschreibung) is a
    pass-through — its describe-statistics output must always flow into a
    tableplot (added together in one plan); node info texts updated.
    Recipe #4 "geojson-wrapped-in-json": karlsruhe-style portals wrap
    GeoJSON FeatureCollections in .json files — peek_dataset first, route
    FeatureCollections to loadgeo (loadjson refuses them), CRS 25832 ->
    WGS84 handled, pointmap is the display; >1000 features are truncated.
    Recipe #5 "show-geo-map": map display INSIDE the app — pointmap is
    option-less and auto-renders on connect (popups from 'name'/'NAME');
    the recipe forbids the small-model drift of handing out HTML/Leaflet
    snippets and invented nodes ("csvloader"). pointmap's nodeTypes info
    text corrected accordingly. TRANSIENT backend timeouts (hosted model
    "process_single_item_agent timed out after 90.0 s", "None after all
    retries") now pause honestly with texts.backendBusy and keep
    proxyState up instead of burning a 90 s tools-flip retry or blaming
    the server; new tests/agentBackendBusy.test.ts.
13. Relay+client double guard for the HTTP-200 wrapper variant (the provider
    answers 200 with "[ERROR: … timed out … None after all retries]" AS the
    model message — debug log 2026-12-12): agentChat.php does ONE bounded
    retry inside the remaining caller timeout (3 s pause, both shapes
    checked), the client keeps wrapped failures out of history and shows
    texts.backendBusy.
12. BUDGET-note noise removed (live test): the "Ich halte hier an" note
    was appended even when the run finished cleanly at maxSteps — now only
    on genuinely truncated runs (last turn already spoke → no note) and
    maxSteps raised 12 → 24 (staged recipes need the room). The config
    popover head line shipped with round 3's bundle: if it is missing in
    the pane, the deployed zip predates it — redeploy.
13b. Evidence check (2026-12-12, 19:24 zip): maxSteps:24, the suppression,
     node-head/flow.groups and backendBusy are ALL in that archive — the
     pane kept behaving like an old build because a stale cached
     index.html serves old hashed chunks. dist/.htaccess (synced to
     public/) now sets Cache-Control no-cache for index.html; hard-refresh
     once after redeploying.
 14. CATALOG PRE-WARM (owner request): the bounded node digest rides the
     SYSTEM content of every request (texts.catalogAnchor + system rule
     "no inventory narration") — the FIRST query is plannable immediately
     after app load/login without a getCatalog round-trip and without the
     inventory-dump answer; getCatalog stays available for fresh reads.
     Pinned in tests/agentLoop.test.ts (174 suite).
 15. ROOT CAUSE of the missing node type (owner DOM dump): the request
     targeted the node-ACTIONS popover (CtxPopover: Aktionen →
     Einstellen/Verbinden/Löschen) — the head line had only landed in the
     three Cfg* popovers. CtxPopover now carries the same head
     ("label (classname) · Gruppe"; the edge menu shows "Kante (<id>)").
     Temp diagnostics removed. Pinned in tests/popoverHead.test.ts
     (183 suite).
 17. USER STOP for the agent (owner: "way to stop agent when it is in a
     loop"): the pane send button becomes a stop button while the agent
     runs — agent.stop() sets the flag AND aborts the pending relay fetch
     (AbortController), so a hung 90 s backend call is cut instantly; the
     run ends with texts.stopNote (de/en), proxy state untouched, design
     unchanged. Pinned in tests/agentBackendBusy.test.ts.
 18. HARD id/name uniqueness (owner: 4 nodes with the same name — after a
     design import nextNode resets and the blind counter collided):
     uniqueIdWithin() bumps numeric suffixes; createFlowNode guards every
     add (agent AND manual), reAddNode (undo) REFUSES to restore over a
     living id (journal reports the drift instead of renaming), and edge
     labels get numeric suffixes on collision (e1-A.2, ...).
 19. WRITE-POLICY tightened (owner live test: "ich habe nichts von
     verbinden gesagt" — the agent did addNode + connectNode without an
     approved plan): ONE unapproved write per run stays a direct op, the
     SECOND write is refused ("needs an approved plan") in all three run
     paths (shared per-run writes.direct state); narration discipline
     added to the system prompt (report only anchor/getState facts, no
     invented history — the hallucinated "frühere Sitzung/entfernte
     Kante" story). Pinned in tests/agentLoop.test.ts with a full
     mocked-relay run. APPROVAL MODEL (owner correction, textual draft
     withdrawn): NO message unlocks writes — "no"/"do something else" is
     equally inert. The approval is the PLAN-CARD CHIP only: stages.plan
     now demands the strict-JSON card envelope (the chip renders off
     pendingPlan, gated to actual cards), and a second-write refusal
     teaches the model ONCE per run (hidden planReminder) to present the
     remaining steps as that card. Regression test: markdown-only plan +
     "ok" stays locked; card + chip click unlocks.
     FENCED envelopes handled (owner live test: the model wrapped the plan
     card in a Markdown fence): stripJsonFence unwraps fences in
     tryParseEnvelope AND the jsonFallback action path, so fenced plan
     cards render and fenced actions execute.
20. SESSION-REPLAY TEST (owner demand 'you test and I verify'):
    tests/agentSession.test.ts replays a realistic conversation against the
    REAL run loop and asserts the visible outcomes only: greeting before
    the first query, catalog anchor on the wire, fenced plan card pending,
    typed text without the chip unlocks nothing, chip click runs the
    build (salvo cap enforced), HTTP-200 backend-failure wrapper -> busy
    note with junk kept out of history, identical-read spam -> honest
    stop, never a budget chat message. Future incidents become a replay
    step here instead of a live test.
     FENCED envelopes handled (owner live test: the model wrapped the plan
     card in a ```json fence): stripJsonFence unwraps markdown fences in
     tryParseEnvelope AND the jsonFallback action path, so fenced plan
     cards render and fenced actions execute. Pinned in
     tests/agentLoop.test.ts. NOTE: reload wipes
     canvas/journal (session-scoped
     by design) — anything visible after a reload was built inside the
     current session; there is no cross-session persistence.
 21. GREETING + budget-marker removal (owner): after app load / login with
     a valid token the pane greets INSTANTLY (agent.greet() — deterministic
     locale text from prompts texts.greeting, once per session, no model
     round-trip; the catalog is pre-warmed anyway). The "Ich halte hier
     an" chat note is GONE: truncated runs set budgetTruncated and the
     pane shows a small footer line ("Schritt-Budget erreicht - Lauf
     gestoppt") instead; budgetStop text shortened. Pinned in
     tests/agentLoop.test.ts (greet-once + truncation marker, 193 suite).
 20. RECIPE #6 "drop-or-rename-columns" (owner live test): renamecols does
     BOTH — mapping a column to an empty string DROPS it (RenameCols.ts
     dropCols path); recipe + corrected nodeTypes info texts (de/en).
 16. removeEdge TOOLS for the agent (owner question "agent doesn't know
     removeEdge"): the split-08 tool set had no edge removal — a wrong
     connection forced node removal. New write tool removeEdge {id} or
     {from,to} (resolver over getState edges, grounded errors with the
     valid edge list), same write gate/trace/journal contract (the undo
     re-adds the captured edge); designOps sink removeEdge mirrors the
     manual edge path (recordRemoveEdge actor-aware). Tool registry 14.
     (183 suite).
15. STORY (agentTasks): every user query lands in the data story as
    agentTasks (session list, 50-entry cap, 500 chars/query) — printed in
    the story html (pdf) as Du/Assistenz protocol pairs (full-pair print
    since the 2026-12-16 fix; the tasks-only print was transient); carried
    in exported design documents via story.agentTasks; RESET on app load
    (empty session), project erase (clearFlow) / design import (new
    project context) and on every successful login (the logout clear()
    covers logout). The tasks are never localStorage-persisted on their
    own (session-shaped, stories outlive them via the exported document).

## Suggested next session order

1. Live test with a tool-capable model: staged flow (search → scope →
   plan → approve → build → review) plus journal undo of the build.
2. Rebuild the full ka-tp vector index (`tools/agentIndex.py` into a flat
   store, ~30–60 min on CPU) and load it with `php tools/pgImport.php
   --from-bin`, then test semantic `search_datasets` end-to-end in the
   pane against the PostgreSQL hybrid backend.
3. Decide on the cross-port proxy base follow-up; then `split-06`
   (design/tasks still pending) or `split-01` residue (15/16) cleanup and
   archive reviews.
 22. DATAINFO RECIPE auto-surfacing (owner live test, 19-step sequence: the
     dataset-stats-table recipe existed but the model never CALLED
     list_recipes -> unpaired datainfo, no preview): adding a trigger node
     now pushes the matching recipe as a HIDDEN context message
     (ADD_NODE_HINTS in agent.ts: datainfo -> dataset-stats-table; goal +
     steps + notes inline, incl. the pairing rule and the preview-lag
     note). getRecipeById exported from agentTools. Pinned in
     tests/agentSession.test.ts (197 suite). Same mechanism ready for
     future trigger nodes (e.g. loadgeo -> show-geo-map) — add one line to
     ADD_NODE_HINTS.
 23. TARGET-DESIGN replay (owner scenario, spielflaechen CSV): a scripted
     capable-model conversation (peek -> fenced plan card -> chip -> a
     4-round build) against a STATEFUL fake workspace (real option merge,
     port occupancy, drop-on-empty renamecols) — the RESULT DESIGN is
     verified against the target topology (loadcsv url / selrows
     Stadtteil=… / renamecols drop Stadtteil / barplot Jahr vs Anzahl),
     with hard invariants (unique node ids, unique edge labels, exactly 4
     nodes / 3 edges). Multi-round builds model the loop's salvo cap (3
     tool calls per turn). Variant tolerance: any valid implementation of
     the target counts (the test asserts the contract, not one transcript).
 24. TESTING-RECORDS protocol (owner rule, permanent): never claim testing
     that did not run — every claim states the command, scope and result;
     suites excluded from a run are named. Real-API records 2026-12-12:
     local Ollama nemotron — intermittent (one HTTP 500 tool-call wrapper
     failure mid-run, green on rerun); deepinfra Nemotron 3.5 Lightning —
     tests/realProvider.test.ts 3/3 green in 8.2 s (toolSupport "text",
     the extraction layers carried the round trip). Credentials live ONLY
     in the git-ignored public/php/config.ini (runtime) and the test env
     (AGENT_API_KEY) — never in the repo (owner rule). Test harness:
     realProvider now supports AGENT_API_BASE roots with a hosted /v1
     infix + AGENT_API_KEY bearer (no literals).
 25. RECORD CORRECTION (owner rule): commit 813c4d9's message claimed
     "offline suite green", but its run had 1 failed file (198-1) that was
     not identified because the output was trimmed and no log was kept;
     three consecutive reruns after the commit passed 198/198, so it is
     treated as an intermittent flake pending identification. Procedure
     fix: suite runs now KEEP the full output (piped through tee to
     /tmp/opencode/vitest-last.log) and every "green" claim in records
     must reference that log; a "1 failed" run must name the file before
     any commit that claims green.

