# Agent assistant (phase 08)

The assistant is a chat pane in the workbench that reads the pipeline,
recommends datasets (keyword **and** semantic vector search over CKAN
portals) and edits the design step by step through the app's validated node
paths. Reference code: digital-codes/rag_demo (PHP chat relay) and
digital-codes/ragExample/search (vector service).

## User quickstart + example prompts

The assistant follows a strict learner flow: **search → scope → plan →
approval → build → review**. It does not write into the design before a plan
is approved.

Typical user prompts after the rework:

- "Find open datasets about playgrounds in Karlsruhe, then suggest one."
- "Use this URL and build a table + chart pipeline:
  <https://.../download/example.csv>"
- "Show this geojson on a map."
- "Undo the last step."

Expected interaction pattern:

1. The assistant proposes bounded dataset cards or asks one clarifying choice
   (discovery happens here — every fact the build needs lands as tool results).
2. It presents one JSON plan card whose steps are validated write-tool
   calls — `{ n, tool: addNode|configureNode|connectNode, arguments }`
   (prose-only steps are refused at the pre-write validation).
3. The user approves via either chip — "Plan freigeben" (checked plan) or
   "Ausprobieren" (build now, review the result on the canvas; same write
   gate, add-try-plan-and-loader-label).
4. The chip runs the plan in plain TypeScript through the SAME validated
   tool paths — NO model call and NO discovery call during execution —
   one trace chip per step, stop at the first failing step, one harness
   summary message (add-deterministic-plan-execution).
5. Corrections are chat messages: the next model run reads the flow
   state and answers with a correction plan card (same execution) or a
   single direct write.
6. If asked to revert steps, it issues PRECISE removals — removeNode/
   removeEdge by id/name, configureNode for option fixes — instead of
   recreating nodes manually; the journal/undo stays a user tool
   (toolbar undo, reduce-agent-read-redundancy).

**LoadCsv label option** (add-try-plan-and-loader-label): the CSV loader
carries a static `label` text option — empty (default) publishes the
unchanged frame; non-empty appends ONE constant string column named by
the option text with the file-name stem as the value (loaded columns win
name conflicts). The origin category is what makes stacked multi-file
frames groupable: label each loader (e.g. the age-group file name), then
`addrows`, then `aggvalues` with the label as `Group` — the per-file
comparison the charts need.

## Components

| piece | file |
|---|---|
| chat relay (keys, tiers) | `public/php/agentChat.php` |
| tool + recipe functional reference | `docs/agent-tools.md` |
| semantic dataset search (hybrid pgvector + trigram) | `public/php/agentSearch.php` |
| GENESIS-Online bridge (search passthrough, table data/CSV) | `public/php/genesisData.php` |
| offline index builder (flat store) | `tools/agentIndex.py` |
| search index import to Postgres | `tools/pgImport.php` |
| tool registry (15 tools) | `src/services/agentTools.ts` |
| validated write/read seam | `src/services/designOps.ts` (sink registered by `WorkFlow.vue`) |
| chat store + tool loop | `src/services/agent.ts` |
| change journal / undo | `src/services/journal.ts` |
| prompts loader | `src/services/agentPrompts.ts` |
| prompt texts (English model surface + de user-facing texts) | `src/assets/agent/prompts.{en,de}.json` |
| pane | `src/components/agent/AgentPane.vue` (slot: `src/views/WorkPage.vue`) |
| designed datasets template | `src/assets/datasets.template.json` |

## GENESIS-Online bridge (add-genesis-live-search, 2026-12-20)

`genesisData.php` is the read-only gateway to the RESTful/JSON API of
GENESIS-Online (`https://genesis.destatis.de/genesisWS/rest/2020`,
POST + x-www-form-urlencoded; the API answers 415 on JSON bodies and
retired its GET/SOAP methods 2025-07-15). Four GET `?service=` modes:

- `find` (JWT): anonymous passthrough to `find/find` — the ONE open
  service; the browser search also calls it browser-direct first because
  the API echoes every request origin in `Access-Control-Allow-Origin`.
- `data` (JWT): one table by exact code via `data/table` — the answer
  wraps the whole table as CSV text in `Object.Content`, parsed to a
  bounded preview (≤3 rows × ≤8 columns) plus counts and a same-origin
  `loaderUrl` for the `loadjson` node.
- `meta` (JWT): `metadata/statistic` passthrough.
- `json` (open, GET, the ONLY file-emitting service): requests
  `data/tablefile` as FFCCSV — the long format with ONE verbatim header
  row (stable destatis tokens: `statistics_*`, `time`, `time_label`,
  `N_variable_code`, `N_variable_label`, `N_variable_attribute_code`,
  `N_variable_attribute_label`, …, `value`, `value_unit`,
  `value_variable_code`, `value_variable_label`) and one row per VALUE —
  and answers a bare RECORD ARRAY keyed by those tokens (the loader
  payload `DataFrame(parsed)` record input takes); the standard
  `loadjson` node ingests it directly, category labels stay verbatim
  (no head heuristics any more; the former `datencsv` wide export
  silently dropped repeated-column labels, e.g. 63911-0005's Geschlecht
  became "(2)"/"(3)" instances — retired with the format). The window
  is the FULL year span 1991..current (an unbounded call only serves
  the dialog-default slice). Tables over the ~40,000-value dialog
  limit answer the Status-98 refusal ("Die Tabelle ist zu gross …
  job=true") — the bridge SPLITS such requests along the time axis
  (recursive `startyear`/`endyear` bisection, live-verified: 45212-0002
  merges 53,856 rows), "keine Objekte" (104) windows count as empty;
  a single year over the limit (or the 250,000-record payload cap)
  answers an explicit German error (the async job=true/resultfile
  queue is deliberately NOT implemented). Merged answers are sorted by
  `time` then classifier codes, so the row order is deterministic
  across re-requests. The former `service=file` CSV variant stays
  retired (owner decision "nur json für genesis"; a `file` call
  answers an explicit service-list error).

**No disk cache (add-proxy-domain-gate):** every gated call downloads
live, serialized under flock (the destatis policy terminates >3
parallel requests; concurrent callers wait at most 20 s, then 503
"beschäftigt"). The former `genesis_cache` directory and the
`cachedir`/`csvttl` config keys are gone.

Credentials live ONLY in deployment `config.ini` `[GENESIS]`
(username/password — they ride as HTTP headers to destatis and never
reach any browser; without the section the anonymous search still works
and the gated calls answer the explicit
"GENESIS-Konto nicht konfiguriert …" error).

**Domain gate:** both relays (`corsProxyExec2.php` and this bridge)
resolve their target through `proxyGuard.php`. `basedir/blacklist.txt`
(one hostname per line, `#` comments, leading dot = subdomains — only
when the file exists) refuses a host with 403 BEFORE any outbound
request; `config.ini [DOMAINS]` maps `host = mechanism:section`
(`userpass:GENESIS` = the username/password headers of the `[GENESIS]`
section — the destatis transport shape; `bearer:SECTION` = an
`Authorization: Bearer` header from a `token` key) and unknown or
incomplete mechanisms fail closed with a 500 config error. A host
without an entry relays exactly as before. Live-verified API shapes
(header transport, envelope forms, flat-file layout, no paging/total)
are recorded in the archive
`2026-12-20-add-genesis-live-search/design.md`.

## No-login in-browser engine: tested and removed (2026-12-18)

A client-side assist tier (Chrome Prompt API "builtin", WebLLM/WebGPU,
wllama/lama.cpp WASM) was implemented in the change
`add-local-engine-assist` and then removed again after three device rounds.
What was tested and what to remember for a revisit:

- **Chrome Prompt API (Gemini Nano)**: web-stable only in Chrome 148+ on
  desktop; the available Chromium builds expose NO `LanguageModel` global
  (headless 158 probe: neither LanguageModel nor navigator.gpu) — needs the
  "Optimization Guide On Device Model" component, Chrome 148+, hardware
  floors (22 GB disk, 4 GB VRAM / 16 GB RAM). Offer-visibility was via a
  Settings "Erkannt" probe line.
- **WebGPU/WebLLM (`@mlc-ai/web-llm`)**: works up to load AND first answers on
  Android, but the GPU device dies repeatedly (`mapAsync … external instance
  reference` / "already disposed") — reload-from-cache loops, window-size
  contract (`context_window_size` positive, `sliding_window_size: -1`) and
  a 0.5B downgrade did NOT stabilize it on phones. On an Intel notebook in
  Edge the model keeps the GPU busy for a while and then RESETS SILENTLY —
  no error message reaches the app (a lost device without a thrown
  exception; a revisit would need a device-lost heartbeat / onDeviceLost
  handling, not only completion-level classifiers).
- **wllama (`@wllama/wllama`, llama.cpp WASM)**: the most robust loader
  (OPFS-resumable download, Qwen2.5-0.5B Q4_K_M 379 MB from
  bartowski/GGUF), n_ctx 1024 with an explain-only
  (persona + recipes digest + capped catalog) prompt that fit.
  Device evidence: Android loads and answers but quality is unusable;
  on an **Intel notebook in Edge the WASM tier runs cleanly and answers in
  complete German sentences — which are mostly hallucinations** (0.5B
  quality ceiling confirmed beyond phones). Removal reason.
- Removal: `localEngine/` module, typings, tests, deps, settings entry,
  store fields, prompt texts all reverted; server proxy path unchanged.
- Revisit idea (todo item): first need on-device debugging (vconsole-style
  log capture) — then candidate paths are a bigger local model on desktop
  via wllama (1.5B+) and/or the hosted IONOS endpoint for a login-free
  read-only explain page; 0.5B-class models do not meet the bar.

## Auth: access.ini, basedir, users.csv (rag_demo model)

All `/php` endpoints resolve auth through `accessLib.php`:

1. `basedir.txt` next to the php files (one line) points at the deployment
   working dir **outside the web root** (default `/var/www/files/`);
2. `access.ini` in that basedir: `JTI` (token id — public, embedded in the
   JWT payload; NOT a secret), `FORCECHECK=1`
   (forbids the localhost `./`-dev file fallback), optional `[PROXY]`
   allow-list (see below);
3. `users.csv` in the basedir: `name,<bcrypt>[,role[,tokenMinutes]]` —
   role drives the tier (`user` vs `dummy`/`any`), the optional column 4
   caps the token lifetime (default 240 min, max 1440);
4. `public.pem`/`private.pem` in the basedir.

**Resolution rule (2026-12-12, owner decision — no more `config.php`):**
files are taken from the basedir whenever `basedir.txt` is set and the
file exists there — `access.ini`, `users.csv`, the `.pem` keys and
`config.ini` (agent tiers/embedding/search/debug), always, local runs
included (localhost detection covers `::1` as well as `127.0.0.1`).
Otherwise **local access only**: the `./`-dev copies next to the php dir
are used. There is no further fallback — remote callers without a usable
basedir get a plain `no config path` 500.

Committed template: `public/php/access.ini.example` (runtime access.ini is
git-ignored; keep it in the basedir).

## Debug file logging

`config.ini` gains a `[DEBUG]` section — off by default:

```ini
[DEBUG]
debug = true
logfile = /var/log/datencafe/agent.log   ; must be OUTSIDE the web root
```

When enabled, `agentChat.php` and `agentSearch.php` append to `logfile`:
every request (user, provider, model, full `messages` array), every
upstream response (or failure), portal queries with result titles — and
for every request after a **design change**, the `debugStatus` the client
attaches: nodes (id/classname/options), edges — **no data
rows** (the journal tail left the model-facing surfaces with the
`revertDesign` retirement, reduce-agent-read-redundancy). The browser sends that field automatically when the design changed
since the last chat request; in-web-root log paths are refused.

`debug=true` in addition activates the **client cap-alerts**
(`improve-agent-mistral-loop-english-prompts`, owner request 2026-12-21):
the relay echoes the flag with every reply and every capped/truncated
surface then shows ONE visible pane note `[cap] <code site> — <clip
settings>` PER SITE (repeats are counted and summarized once at run end;
the notes are display-only and never ride the model wire) — wire trim
(`buildWire`), out-of-window tool-result replacement (`trimmedHistory`),
stateAnchor slice, catalog anchor line cap, step-budget stop, relay 4xx
size caps, catalog digest bounds (`boundCatalogInfo`/`boundCatalogFunction`,
300/420), the `get_dataset` numeric page cap and the tool name/title
`truncate()` cuts (site strings are the literal code locations; bundle
lines are meaningless after minification). By-design bounds do NOT alert:
the bounded preview (10 items / 5 rows) and the brief-info clip in the
two-tier catalog (110 chars per class line — the full contract is fetched
per class via getCatalog classid). With
`debug=false` nothing is alerted; browser console keeps the `[cap]`
warnings only while the gate is on (src/services/capDebug.ts).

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
- `[LOCAL]`/`[REMOTE]` — beyond the chat fields, each tier carries its
  **embedding** settings (`emburl`, `embmd`, `embkey`, optional
  `embtimeout`): semantic search embeds the query with the endpoint of the
  CALLING tier (role `any`/`dummy` → LOCAL, `user` → REMOTE) — the
  standalone `[EMBED]` section was dropped. OpenAI-compatible
  `/v1/embeddings` (hosted deepinfra alike) and Ollama's native `/api/embed`
  are both accepted. The vector index must be built with a model compatible
  with the querying tier's embeddings (`tools/agentIndex.py --tier`).
- `[DB]` — Postgres connection of the search backend: `dbname`, `dbuser`,
  `dbpass` (+ optional `dbhost`/`dbport`, default `127.0.0.1:5432`). The
  database needs the `pgvector` and `pg_trgm` extensions (created once by
  the operator); the `datasets` schema + indexes are created
  idempotently by `tools/pgImport.php`.
- `[SEARCH]` — hybrid relevance weights: `vectorWeight` and
  `trigramWeight` (default 1, ≥ 0, not both 0). One query ranks by
  `(wv·vectorCos + wt·trigramSim) / (wv + wt)`, i.e. each signal's
  importance is individually configurable per deployment (e.g. `0.7`/`0.8`
  slightly favours the lexical/trigram signal). The former
  `backend`/`dsn`/`flatUrl` keys and the python flat search service are
  retired — Postgres is the only semantic backend; if the DB is
  unreachable `agentSearch.php` answers 502 and the client falls back to
  live CKAN keyword search.
- Word blacklist (owner decision 2026-12-15) — `public/php/blacklist.json`
  (committed; `{portals: [{name, url, words}]}`, `name` = portal id of
  `datasets`/datasets template, `url` = base URL for documentation):
  blacklisted query words (case-insensitive, exact word match) never
  contribute to the trigram signal for that portal; with no portal scope
  the union of all lists applies; a missing/invalid file disables
  filtering (search never fails on it). The vector embedding always uses
  the original query. Seed list: `karlsruhe`/`karlsruher`/`transparenz`
  (ka-tp), `govdata`/`deutschland`/`deutschen` (govdata).

Auth reuses the datencafe JWT (same accessLib keys/jti mechanics as
`corsProxyExec2.php`, plus the role claim). The proxy is stateless: the
client sends the whole `messages` array per call, so follow-ups work with
zero server-side session state.

## Model fallback chain and visible waits (owner decision, 2026-12-15)

- `agentChat.php` tries a **model fallback chain** on upstream errors
  (0-bytes timeout, 5xx, hosted busy): `model_alt1`/`model_alt2`/`alt3`
  in the same `[REMOTE]`/`[LOCAL]` section share the section's url+key and
  are tried in order; the whole chain shares the `timeout` budget (per
  attempt ≥ 25 s). With no alt keys configured the historic bounded
  same-model retry applies. Client-picked named model entries
  (`<id>.url`…) stay on the same-model retry (section alts may belong to
  another provider). The response's `model` field shows what really
  answered; the agent logs every switch.
- **Visible waits**: the pane shows "wartet auf Modellantwort … Ns"
  (abort button available) while a run waits upstream, the chat pushes the
  existing busy note on a consumed budget, and when the proxy answered
  with a different model an honest switch note ("… weiter mit {model}")
  appears (new `modelSwitched` prompt text, de/en).

## Run-discipline budgets: read redundancy + state refresh (2026-12-22)

- **Unchanged-design read budget** (`maxUnchangedReads`, default 4):
  `getState`/`getPreview` executions with no successful write in between
  are refused past the budget with a short note; ANY successful write
  resets the counter. This closes the read-only loops (a real
  mistral-5-0-nano session re-read the store ~9x and burned ~175k tokens
  ending with zero writes).
- **Per-class contract cache**: a repeated `getCatalog {classid}` for an
  already-served class is refused (the fn: contract already rides the
  history) — ONCE per class per run.
- **Slim model-facing state**: the `getState` answer drops empty
  `sigs`/`specs`, per-option label/type display strings and the journal
  (the journal remains the app's undo history; `revertDesign` is RETIRED
  from the model surface — removals ride precise removeNode/removeEdge
  instructions by id/name).
- **State refresh on design deltas**: user canvas edits are async; the
  harness fingerprints the design per turn (journal length extended by
  `designFingerprint`) and injects ONE hidden slim state snapshot per
  delta into the next wire, resetting the read budget.
- **Tighter context**: `maxChars` 45000, `historyTurns` 8 — stale tool
  payloads evict in read-heavy runs instead of riding every request.
- **Dataset discovery lock** (add-dataset-discovery-lock, 2026-12-22;
  shared selection via decouple-agent-and-search, 2026-12-25):
  the discovery stage ends with a SELECTION CARD (dataset + one line
  per resource); the lock chip stores the resource set as the run
  contract. While locked, `search_datasets` is refused harness-side
  (no upstream query) with the `discoveryLocked` note naming the
  unlock paths; any locked dataset's `get_dataset` answers from its
  cached per-dataset envelope (`fromCache`) — byte-stable and
  eviction-proof; the plan-coverage gate binds to the locked urls on
  "alle" intent; the pane shows the locked dataset with a Release
  control (chat phrases like "suche neu" unlock at run start). The
  lock source is SHARED with the standalone dataset-search surface
  (toolbar magnifier): a multi-dataset selection made there (works
  logged-out over the public search path) establishes the SAME lock —
  the pane shows it as the selection contract ("2 datasets: ..." title,
  the flattened resource set), the whole selection is the coverage
  reference, and the pane-session reset clears both surfaces.
  STAGING ENFORCEMENT: teaching alone was not enough (live: nano
  planned right after the detail in the same run) — the harness hides
  such a premature plan card and re-asks ONCE with the selection
  envelope demand (`texts.selectionRequired`, run-scoped
  `discoveryStaged`/`stagingNudges`); after that the plan passes and
  the user can still stop the run.
  Live replay (2026-12-22 21:24-21:2x, dev server + live mistral):
  discovery run 38 tool calls -> enforced selection card (7 resources)
  -> operator locked -> the pick+build runs carried ZERO further
  search_datasets/agentSearch queries (relay log) and the locked-urls
  build executed (7 labeled loaders = the locked set). Plan-config
  quality inside the card stayed weak (wrong agg roles, no
  year/mirror nodes) — nano model quality, tracked in todo 28.

### Live observation (school-pyramid supervision run, 2026-12-22 19:19-19:38, dev server + live mistral relay)

Goal given to the model: from the "schulen" DB-scope search (location
karlsruhe), build a Pyramide with the school types as categories for
Karlsruhe total and a selectable year. Operator supervision only (goal
messages, plan review via the chip path, corrections after honest stops);
no hand-building. Evidence: /tmp/opencode/schultest-*.json/png,
relay log agent.log.

- **Result: goal achieved.** Final design: 6 labeled loadcsv (one per
  school-type resource; label=Schulart, labelvalue=type), addrows stack,
  dfmath to-number (Schueler/-innen_num), aggvalues (Jahr Group +
  Schulart Group + Sum numerics = Karlsruhe total), selvalues(Jahr) +
  selrows(equal 2014, year editable in the popover = the selectable
  year), renamecols (Jahr out), dfmath mirror (num * 1), pyramidplot
  (xaxis=Schulart, left/right explicit). Rendered pyramid option
  verified: 6 categories, right positive + left negated (mirror),
  Grundschule 8813 / Gymnasium 11642 for 2014 — matches the aggregated
  frames. The model reached the same shape twice (38- and 49-step cards)
  and corrected configuration order errors when refused honestly.
- **Wire discipline (AFTER numbers)**: 78 relay requests over the whole
  supervision, min/avg/max 10.3k/30.3k/42.2k chars per request (45000
  ceiling KEPT — eviction active), ~2.37M chars total across 10
  phases incl. two conversation resets and all correction rounds.
  The discovery phase (goal -> first 38-step plan, 7-addrows-family
  coverage + contracts + peeks) took 36 requests / ~1.19M chars and
  ENDED IN A PLAN, compared to the 2026-12-22 11:41 BEFORE session
  (35 requests, 45-61k chars each, zero writes, no plan).
- **Worked as specced**: per-turn salvo refusals with the actionable
  skip note (model re-issued single calls), unchanged-design read
  budget refusals, contract-cache refusals, state answer slim (no
  journal), design-delta hidden snapshot injected after operator
  corrections, deterministic executor pre-write validation + honest
  one-line stop at the first failing step (out-of-order configure,
  live-verified), plan approval consumed at run end.
- **Findings (follow-ups registered in docs/todo.md 28)**: (a)
  `planReminder` teaches the RETIRED legacy card schema
  ({"n","action","detail"}) — the executor rejects legacy cards; (b)
  `mapCurrents` rejects numeric-string currents against numeric choice
  lists ("2014" vs [2012..2021]) and the designOps error then names the
  SAME ids twice ("invalid option id(s): columns, mode, filter; valid
  ids: mode, columns, filter") when only some keys fail; (c) the
  contract cache outlives the 8-turn history window: re-fetch refusals
  ("already in the history") hit after history eviction dropped the
  entry — nano could not recover and gave up (design risk realized);
  (d) after direct-write gate refusals nano degenerated into a repeated
  hallucinated "server unreachable" line (twice) — a `reset()` (fresh
  conversation, design kept) recovered it immediately and it produced
  the correct 9-step card in 21 s.


## Mistral REMOTE tier support (owner decision, 2026-12-21)

- The deployment's `[REMOTE]` section serves `https://api.mistral.ai`
  (`mistral-5-0-nano`, `model_alt1 = mistral-5-flash`); `agentChat.php`
  carries a four-part mistral-5 reasoning adaptation, gated on "mistral"
  in the section url so deepinfra (and any other provider) keeps the
  plain wire (findings recorded 2026-12-19 in
  docs/model-eval-remote-test-2026-12-19.md, applied to the production
  relay 2026-12-21):
  - **Message-order sanitizer**: tool results orphaned by client history
    trimming are dropped, and un-answered salvo call ids (the client's
    one-call-per-turn cap, todo 16a) are flushed as synthetic
    `[skipped]` tool results after the answered run — mistral requires
    one response per call id (code 3230); a trailing plain assistant
    message gets mistral's `prefix: true` continuation flag.
  - **Tool-schema guard**: php's json round-trip turns the client's
    empty maps into lists (`properties: {}` re-ships as `[]`, mistral
    code 3260); schema dictionaries are rebuilt (empty maps back to
    `{}`) and empty `required` lists dropped.
  - **Temperature handling**: mistral-5 reasoning model ids
    (`mistral-5*`) never receive an explicit temperature — the relay
    omits the field for them upfront (code 3051 would refuse it:
    "temperature is controlled by reasoning_effort"). Non-reasoning
    mistral models and deepinfra keep temperature. A bounded 3051 retry
    (drop the field, resend once; the chain then stays temperature-free)
    remains as the safety net for config model chains that land on an
    unknown reasoning-model id. (2026-12-24: the upfront omission
    replaced the previous always-send-then-retry flow, which burned one
    guaranteed 3051 round-trip per request — one retry log line per call
    in agent.log.)
  - **Content normalization**: mistral-5 answers `content` as an array of
    typed blocks (`[{type:"thinking",...},{type:"text",...}]`); text
    blocks are joined to the plain string the client expects everywhere
    (plan parsing, trace, chip display), thinking blocks are dropped.
- deepinfra `[REMOTE]` behaviour is byte-for-byte the pre-mistral wire
  (verified 2026-12-21 with a wire-capture upstream: sanitizer/schema/3051
  paths all no-ops; `properties: []`, seed/random_seed forwarding intact).
- **`reasoning_effort` knob** (2026-12-21): an optional per-section config
  key (`[REMOTE] reasoning_effort = low`) is forwarded ONLY when the
  section url is a mistral endpoint and the value matches the documented
  enum (`none|minimal|low|medium|high|xhigh|max`); anything else — and any
  non-mistral url — never receives the field. Cuts the reasoning-model
  latency strikes observed on mistral-5 (>180 s hangs) without touching
  sampling.

## Prompt language: English-only model surface (owner decision, 2026-12-21)

- Everything the MODEL reads is single-language English: system prompt,
  stage teachings (search/scope/plan/review), tool descriptions, card
  teachings, recipes and the node-catalog texts served in `getCatalog`
  and the NODE CATALOG anchor. These do NOT vary with the UI locale.
- User-facing assistant strings (greeting, busy/stop/repair notes, trace
  labels, chip labels) stay de/en localized and follow the app language
  setting as before; the de prompts file now carries ONLY that user-facing
  subset.
- The answer language is deterministic: the system prompt ends with
  "Write your final answers in German/English." derived from the app
  language setting at send time (width zero interpretation of the question
  language). A German UI answers German even to English questions.
- The registry (tool descriptions + recipes) is initialized once from the
  English set at module load, replacing the old "last locale call wins"
  mutation.
- Read tools execute up to `maxReadCallsPerTurn` (default 3) per model
  turn; writes stay one-per-turn and plan-gated; cap-refused calls get an
  actionable skip note naming the tool to re-issue next turn. Unknown
  tool names answer with the registered tool names (mistral
  `get_state` -> `getState` recovery), a tools-flip fallback wire carries
  a "tools unavailable in this turn" note, and harness messages
  (coverage re-present) reuse the compact dataset envelope lines with no
  verbatim bound counts.
- **Catalog text fidelity + wire budget (live-session fixes 2026-12-21)**:
  the loadcsv model-facing texts now carry the `label` option WITH its id
  inside the digest bounds (the old texts listed url/license/attribution
  only and the label mention was ellipsized — the model could describe a
  label but never derive the option id); the client `maxChars` budget
  rose 30000 -> 60000 because the system block alone (prompt + 18000-char
  catalog anchor) consumed ~19k and the trim loop stripped the run down
  to a handful of messages — the model restarted mid-build ("Womit soll
  ich starten?") and lost the user's per-file label instruction (budget
  since tightened to 45000, see the run-discipline section above).



## Chat tool loop and stages

The loop is client-side (`services/agent.ts`); the page owns the graph.
Reads run freely; writes (`addNode`, `configureNode`, `connectNode`,
`removeNode`, `removeEdge`) are gated on an approved plan (or single
direct ops) — 15 model-facing tools since `revertDesign` was retired
from the surface (2026-12-22, reduce-agent-read-redundancy; owner
decision: history handling is not the model's job). Chat revert
requests answer with precise removals (removeNode/removeEdge by
id/name against the state anchor) or removable plan-card steps; the
journal remains APP-level history (toolbar undo, executor
journal+undo, nothing discarded) and the model-facing `getState`
carries no journal entries, so "modify" flows plan against the
harness-provided state (anchor + slim getState + delta snapshots).
`getCatalog` is a two-tier catalog (2026-12-21 owner decision, brief
anchor + on-demand detail): the no-arg answer and the NODE CATALOG
anchor carry SHORT per-class lines (bounded info, no fn text — the
anchor stays within its 6000-char cap), and getCatalog with a classid
fetches the FULL fn: contract of that one class before it is configured.
The model-facing text continues here:
(for the MODEL, since 2026-12-21 always the ENGLISH `en` label + info
texts from `nodeTypes.json` — the localized de/en entries stay reserved
for user-facing popovers; the english info texts state what a node does
and whether/when it is configurable — e.g.
tableplot has NO options, charts expose axis options only after data is
connected), plus the declared input ports, plus (2026-12-19) each
implemented node's machine-oriented `function` text — an operational
pandas/SQL/NumPy-style implementation contract with option ids, defaults
and limits, whitespace-collapsed and bounded to 280 chars in the digest
(`boundCatalogFunction`). The prompts direct the model to derive plans,
option ids and configuration arguments from that `fn:` text plus
`getState` (see `src/assets/agent/prompts.*.json`); classes that resist
the notation are flagged in `docs/node-function-review.md`. The pre-warmed
NODE CATALOG
anchor in every system message renders ports as `<port>:<kind>` and the
output as `out:<kind>` (dataframe = table, featureset = GeoJSON
FeatureCollection; fix 2026-12-16 — the anchor previously showed
`[object Object]` for the input objects). The anchor carries every
implemented class as BRIEF lines within the 6000-char two-tier budget
(2026-12-21 owner decision: factor 3-5 below the former 18000-char full
catalog — the 2026-12-19 story-tpKa1 finding that a hard slice hid
classes stays addressed by the brief-line form, and the per-class fn:
contracts move to the on-demand detail tier); overflow drops entries
from the END, never a fixed count. `configureNode` sets options by
option id — valid ids, ranges and select choices come from
`getState` (`options[].id/value/current`); unknown ids are refused with
the valid ids listed, an options-less node names that fact, and real
`configure()` failures surface verbatim so the model can self-correct.
The live option widths follow the app's own popover contract (value-pop
nodes take the value array, mixed-pop nodes the JSON string — see
`WorkFlow.vue`).

Two targeted feedback paths (change `geo-points-from-table`, 2026-12-16):
dynamic selects rebuilt from input data (e.g. `geocreate` lat/lon) start
with an EMPTY choice list — configuring them then rejects with
"select <ids> have no choices yet: connect their data input first" instead
of a generic invalid-option line; and a `connectNode` call that wires a
`geocreate` still missing its coordinates input returns a `tip` naming port
B and stating that connecting the SAME source to both ports is fine.

URL provenance gate for loader nodes (change `add-url-provenance-guard`,
2026-12-17 — owner report: the model invented plausible CKAN addresses like
`opendata.karlsruhe.de/datasets/…` instead of copying search results): the
agent tool seam tracks every resource URL the session has legitimately seen
— `search_datasets`/`get_dataset`/`find_related_datasets`/`peek_dataset`
results (only on success), the curated catalogue resources in
`datasets.template.json`, http(s) links the USER pasted in chat (in
`send()` AND the strict-JSON fallback), and loader `url` options already
configured in the design. When `configureNode` sets a loader's `url`
option (loadcsv/loadjson/loadgeo/loadexcel; absolute http(s) values only)
with an untracked URL, the write is refused with an honest validation
error naming the allowed sources — the node config stays unchanged (the
established invalid-action pattern). Matching is strict normalised
exact-equality (`src/services/urlProvenance.ts`): a known portal BASE url
never vouches for an invented path under it. The user path is untouched by
design: a pasted "load this: <url>" message notes the URL as source `user`
and passes the gate; manual popover configuration, the manual
download-then-upload bridge and design re-import never run the check.

Dataset coverage contract (2026-12-20 `fix-dataset-coverage-gaps`, paged
envelope 2026-12-21 `improve-agent-mistral-loop-english-prompts`):
`get_dataset` answers in a COMPACT numeric-page envelope — a header line
(`total/from/count`) plus one line per resource (`title | format | url`),
bounded by COUNT (default page from `datasetPageSize`, numeric hard cap
200), never truncated mid-text. Oversized datasets paginate: the answer
states total and the applied window, and a follow-up call with the numeric
`from` offset lists the remaining resources in dataset order — every served
page registers its urls as provenance. The planning prompt teaches the ALL
rule generically (no verbatim counts): when the user asks for all
files/groups of one dataset, `get_dataset` runs first and the plan carries
ONE loader step per listed resource (zero sampling, zero "later"
deferrals). The client loop enforces the contract: it captures the latest
`get_dataset` answer (same-title answers union into the pin, so page
walks grow it), hides gapped plan cards and re-plans within two bounded
nudges (enumerating via search + a full-cap `get_dataset` itself when an
"all of X" run never captured coverage), and reports remaining gaps
honestly after the budget. Tool results are NEVER character-truncated —
the former 4000/6000-char mid-text caps are gone (bounds are counts:
rows, resources, pages); the conversation stays bounded by the maxChars
budget and the server-side cap.

Stages per prompts JSON: **search → scope → plan → review** (the build
stage retired with the deterministic executor — execution is harness work)
— the model presents dataset/plan cards and ends its turn; the user confirms;
each tool call appears as a trace chip on ITS turn (per-round attribution
in `agent.ts` — the shared per-run array is sliced per push, never passed
by reference; consecutive turns that ran the identical tool sequence
collapse into one chip row with a ×N counter, rendered by
`AgentPane.vue`). A run stops honestly at `config.maxSteps` (48 steps);
the pane shows a budget-stop footer marker when a run hit that cap.
Tool manifests are MCP-shaped
(`{name, description, inputSchema}`) so they can be lifted to MCP servers
later without redesign; on the wire they are translated to the
OpenAI-compatible function format (`{"type":"function","function":{...}}`)
per request — endpoints like Ollama's /v1 refuse MCP shapes verbatim.

Text-only backends: the client requests a strict-JSON action envelope one
call at a time (prompts key `jsonFallback`), validates, and uses one repair
round on malformed JSON.

Write-loop guard (2026-12-19, `add-agent-loop-guard` — live sessions showed
runs oscillating `configureNode` values that never changed the design and
burned the step budget). Around every write tool call the loop reads a cheap
design fingerprint (`designFingerprint`: sorted node `id|classname|option
currents` + edges; journal excluded) and feeds it to
`progressStep`/`writeGate` (`src/services/agent.ts`, pure + exported): a
write that leaves the fingerprint unchanged counts against
`config.maxNoProgressWrites` (default 3) — the result carries an honest
"changed nothing" note and past the limit further writes are refused; a
fingerprint that re-appears after intermediate states (A→B→A oscillation)
stops the run with the `loopStop` note after `config.maxStateCycles`
(default 1). Real progress never triggers the guard; the `repeatGuard`
(unchanged identical-call refusal) and the consecutive tool-error stop
remain in force on top.

## Serving the /php endpoints in deployment and local tests

Deployed (Apache): the app serves `/php/*` same-origin; `public/php/.htaccess`
denies `*.ini`, `*.pem`, `*.csv` — real keys in `config.ini` are never
downloadable. During `npm run dev` (Vite) the client falls back to
`DEVPROXY` (`http://localhost:9000`) — make sure that host actually serves
`public/php` (e.g. `php -S ...:9000`, phase-05 setup). Testing against the
built app on a plain `php -S` (e.g. `:9005`): browse via the **machine
hostname, not `localhost`**, so the client uses same-origin `/php/*`
(`php -S` ignores `.htaccess` — keep real keys out of the local
`config.ini`).

## Vector index: generate, locate, use in testing

Vector data is **never committed** — builders and services are in the repo,
the index is a deployment/test artefact in the filesystem.

### 1. Generate

The embedding endpoint for the tier (default `local`, see `--tier`) in
`config.ini` must point at a BGE-M3-compatible endpoint (Ollama
`bge-m3` or hosted `/v1/embeddings` like deepinfra) — the reader defaults to
`../public/php/config.ini`, so the same file your deployment already has
works for the build:

```bash
# small/medium corpora — flat store (ka-tp scale, verified: ≈3.4k rows)
python3 tools/agentIndex.py \
  --csv  /mnt_cloud/oklab-shared/odd26/DatenPortale/ka-tp/items1-karlsruhe.csv \
  --portal ka-tp --backend flat --out-dir /tmp/opencode/agentStore
# govdata-scale (550 MB, one row per distribution) — flat store streams the
# same way (the former --backend pg SQL route now lives in tools/pgImport.php)
python3 tools/agentIndex.py \
  --csv  .../items1-govdata-de.csv --portal govdata \
  --backend flat --out-dir /var/lib/datencafe/agent
# history note (2026-12-16): govdata was imported from this CSV, then
# dropped again for size (DB dumped first) — it is NOT part of the corpus;
# re-import would be `php tools/pgImport.php --csv .../items1-govdata-de.csv
# --portal govdata --tier remote --embed-chunk 512`
```

Row selection: rows without title+notes are skipped; `--limit N` builds a
smaller (fast) test index. Where the files land:

| source | location | contents |
|---|---|---|
| flat store (`agentIndex.py`) | `--out-dir` (e.g. `/tmp/opencode/agentStore`, default `/var/lib/datencafe/agent`) | `vectors.bin` (fp32 row-major), `meta.jsonl` (one JSON doc per row: portal/package/title/notes/url/file/group), `dim.json` |
| Postgres (`tools/pgImport.php`, `tools/ckanCrawl.php`) | the `[DB]` database | `licenses` table (id, uri UNIQUE, label) + `datasets` table (`... license_id -> licenses.id, crawled_at/date/latest timestamptz, location text, geo jsonb, name/rid/dataset_id, dup_group_id -> dup_groups.id, embedding vector(dim)`, HNSW cosine index, trigram GIN on title/notes_description) |

### 2. Fill the corpus: offline harvest (`tools/pgImport.php`) and live crawls (`tools/ckanCrawl.php`)

`php tools/pgCorpusLib.php` is only a library — the two CLIs share it so
harvest-file imports and live crawls map columns byte-identically.

`php tools/pgImport.php` creates and migrates the schema idempotently —
including the normalized `licenses` table, the guarded
`notes` → `notes_description` rename and the provenance columns
(`crawled_at`/`date`/`latest`/`location`/`geo`) — and upserts in batches —
PHP CLI on `pdo_pgsql` only, no pip/docker, PG15-compatible (runs on remote
PG15 and local PG18 alike). Sources and modes:

```bash
# (a) import an existing flat store as-is (no embedding endpoint calls;
#     legacy meta without the new keys imports with NULLs):
php tools/pgImport.php --from-bin /var/lib/datencafe/agent

# (b) recreate the index from resource descriptions (re-embeds; corpus text
#     = title + notes_description + group, where notes_description = the
#     harvest's notes + description combined):
php tools/pgImport.php --csv .../items1-karlsruhe.csv --portal ka-tp --tier local
php tools/pgImport.php --json .../items1-bw.json --portal bw \
     --crawled "2026-10-29 17:34"          # portal-crawl stamp (Europe/Berlin)

# (c) embedding-free ops mode: drop one portal's rows (others untouched):
php tools/pgImport.php --delete-portal govdata       # --dry-run counts only

# (d) incremental sync (--sync on a harvest; a portal-diff, not a re-import):
#     rows are keyed by content — portal:package:<key> from name+url, the
#     CKAN resource uuid (row key `rid`) when a harvest exports it, and tied
#     rows (same package+name+url) separate via their notes/created bundle
#     (never sequence numbers). Unchanged rows skip the embedding endpoint
#     (metadata like crawled_at still refreshes); changed rows re-embed in
#     place; new rows embed; rows gone from the harvest are reported and
#     only deleted with --prune (opt-in). On the first run an existing
#     positional-id corpus is re-keyed with copied embeddings (no re-embed).
php tools/pgImport.php --json .../items1-karlsruhe.json --portal ka-tp --sync
php tools/pgImport.php --json .../items1-karlsruhe.json --portal ka-tp --sync --prune
php tools/pgImport.php --json .../fresh-harvest.json --portal bw --crawled "..." --sync --dry-run

# helpers: --dry-run (counts + DDL, no writes, no embedding calls),
# --limit N (small test index), --batch N, --embed-chunk N,
# --crawled "YYYY-MM-DD HH:MM[:SS]" (crawl stamp per batch), --location STR
# (batch location default; a row's own location/geo keys win),
# --dbhost/--dbport/--dbname/--dbuser/--dbpass overrides,
# --agent-config <path> (default: basedir config.ini, dev copy
# public/php/config.ini as local fallback)
```

Re-running the same source is safe (rows are replaced by their stable id
`<portal>:<package>:<rowidx>`, metadata refreshed wholesale). No service to
start: `agentSearch.php` queries Postgres directly.

Column semantics (owner reviews 2026-12-15/16): `tools/pgImport.php`
accepts BOTH harvest shapes and normalizes them per row — tp-style
(`items1-normal-*.csv`/`.json`: `url` holds the real link, `file` a local
mirror path → table `url` = link, `mimetype` derived from the file
extension) and older ka-tp harvests (`url` holds a mimetype/format
string, `file` the link, mapped 1:1). CKAN field legend (the two-level
model behind the confusing names — datasets were called "packages" in the
API): dataset `name` = the URL slug (unique, lowercase — our `package`
column), dataset `title` = human title (our `title`), dataset `notes` =
the dataset description in markdown (merged into `notes_description`),
resource `name` = the file/track label (our `name` column), resource
`description` = the per-resource download hint (merged into
`notes_description`; often nearly empty — govdata 69%, bw 38%, ka 26%
filled). The combined corpus column
`notes_description` merges harvest `notes` + `description` (newline-joined
when both differ, identical texts once) and feeds the embeddings; the API
response key stays `notes` (truncated). The harvest's `license_id` is
normalized into the `licenses` table (uri unique, `label` human-readable
for known dcat-ap.de/dl-de values, NULL when unknown; empty license → NULL
reference); empty/absent harvest timestamps map to NULL — `date`/`latest`
come from the harvest's epoch-millis (JSON) or UTC datetime strings (CSV),
`crawled_at` is the per-batch portal-crawl time given with `--crawled`
(Europe/Berlin). All three are returned as ES ISO-8601 strings with
offset; `location` (batch `--location` or per-row value) and `geo` (jsonb
passthrough, set by geofixed harvests) ride along per result. The dataset
uuid (`dataset_id`, the harvest `id` — one per package) is stored on every
row and returned per result, so a surfaced dataset can be update-checked
against the live portal via `package_show?id=<dataset_id>`. The table
columns `mimetype` + `url` feed the API response (no legacy `file` key);
flat store files keep the raw harvest keys unchanged. Document ids are
stable and content-derived (`<portal>:<package>:<key>`; sync mode — see
above — classifies unchanged/changed/new/gone so updates skip re-embedding).
The trigram signal
is word-level: per query word, the best `word_similarity` against
title/notes_description — a generic word ("Karlsruhe") can no longer
outrank the topical word.
Mimetype derivation bug fixed (owner report 2026-12-16): the extension
heuristic used to take everything after the last dot anywhere in the URL, so
dots inside hosts (`www.berlin.de`, `mobidata-bw.de`) leaked whole URL tails
into `mimetype` (`de/graphiql`, `de/geoserver/tba/ows`, `de/sen/.../`
wahlatlas pages — 2,136 rows). `fileExtMime` now reads the LAST path segment
only and accepts purely alphanumeric extensions up to 12 chars; endpoint and
page URLs derive an empty mimetype (the URL itself still says "queryable
endpoint"). All affected rows were repaired in place on 2026-12-16 (no
re-embed — mimetype is not embedded text); earlier "intentional oddity"
wording about `de/graphiql` rows described this bug, not a feature. Resource
`format` values from CKAN would be the precise signal — hand-over: export
them in the harvest scripts.

**Duplicate-group association (2026-12-16)**: resources with identical
(name, url) — the same distribution linked from several portals, e.g.
`mobil.trk.de` geoserver services in ka-tp AND bw — are LINKED, never
skipped: each such identity forms one `dup_groups` row and its members
reference it (`datasets.dup_group_id`), >2 copies supported. Membership
is recomputed idempotently after every crawl/sync/import; search results
carry `dup_count` (number of OTHER copies, null outside groups) so the
agent can say "2 more copies exist (bw, readi)".

### 2b. Crawl live CKAN portals (`tools/ckanCrawl.php`)

Fills the index directly from the portal APIs — metadata only, **no
downloads** (the mirroring side of the Python reference scripts stays
out; the ka-tp compatible fixes are metadata-level: package
`3d-gebaudemodell-der-stadt-karlsruhe` skipped, ArcGIS/geoportal query
URLs stored verbatim). Retrieval rides paged `package_search` (one
request per ~1,000 datasets, not one per dataset) and every crawl flows
through the sync engine: members-only metadata refresh for unchanged
rows, re-embed only for changed/new; duplicates get linked (above).
Collective portals (readi = the Technologieregion data space) map their
member cities into `location` from the dataset's organization (Stadt X →
x; cross-city buckets stay NULL). Portals + skip list live in the
deployment `config.ini` `[CRAWL]` section (committed example).

```bash
# first fill of a portal (embeds each resource once):
php tools/ckanCrawl.php --portal readi
php tools/ckanCrawl.php --portal ka-tp --location karlsruhe   # live diff; batch location default for org-less rows
# preview without writes/embeds:
php tools/ckanCrawl.php --portal bw --dry-run
# restrict to a few datasets while testing:
php tools/ckanCrawl.php --portal readi --limit 5

# NOTE (portal regression CLOSED 2026-12-25): the bw CKAN API is back —
# it moved under the /ckan path prefix, so the base url gains it:
#   portals[bw] = https://www.daten-bw.de/ckan   (config.ini [CRAWL])
# Verified live 2026-12-25: www.daten-bw.de/ckan/api/3/action answers —
# package_search count=2131 (metadata fresh to 2026-12-24), facet.field
# groups+organizations and package_show all work; the test front
# www-test.daten-bw.de/ckan/api/3/action/... serves 2464 datasets (help
# fields leak the backends odpbw-ckan[.bwl.de]:5000). The root /api/3/action
# paths STILL 404 behind the Next.js front — the 2026-12-16 hunt closure
# stands for the root, the /ckan prefix was the miss. WAF: daten-bw 403s
# non-browser user agents (default curl AND the polite crawler UA) with an
# HTML error page — fetchPage() retries a 403 with the browser UA constant
# (S_CRAWL_BROWSER_USER_AGENT; sharedConstants.json crawl group); readi and
# ka-tp keep the crawler UA. Dry-run crawl verified end-to-end 2026-12-25
# (config resolution, UA escalation, paging, mapping, sync classification).
# The repo example + the local deployment config.ini carry the new value;
# the production server config still needs it at next deploy (todo 32).
# OOM fix (owner report 2026-12-25, full bw crawl died at the stored
# fetchAll — "Allowed memory size of 134217728 bytes exhausted"): (1)
# ckanCrawl maps each page's datasets IMMEDIATELY and frees the raw page
# before the next request (the raw CKAN arrays used to be held for the
# whole portal); (2) pgCorpusLib syncCorpus streams the stored portal
# corpus in keyset windows and keeps only COMPACT state — fingerprint
# hashes + legacy match keys (both name variants precomputed for the
# global with-name flag), no full stored rows. Classification outputs
# verified byte-identical on the limit-20 regression (changed=29 new=2
# gone=9953); the FULL bw dry-run now completes in 17 s within 80M
# (~48M headroom under the 128M default): 2131 datasets / 9970 resources
# / 3 requests, geojson-probe 81->77, changed=8892 new=1078 gone=1090.
# CAUTION re the first REAL bw crawl: 'changed' re-embeds (~8.9k rows at
# current drift) through the configured embedding tier — schedule it; gone
# rows stay (no --prune per policy). → DONE 2026-12-25 (owner run,
# completed in 300 s incl. the ~8.9k re-embeds through the LOCAL tier).
# db evidence: bw=11,060 rows = exactly 9,970 crawled 2026-12-25 + 1,090
# gone rows kept; all 11,060 rows carry embeddings; ZERO legacy positional
# ids left — the whole bw corpus is re-keyed to stable content-derived ids;
# mimetype geojson=292, dup groups 577 total with 1,325 bw members.
# Remaining: production server config at next deploy (todo 32); the daily
# cron now refreshes bw like readi/ka-tp.
# Deployment-host WAF tier (owner report 2026-12-25, spitaler): RESOLVED —
# the deployment was simply not fully updated (works after sync); the
# ladder guards the general case. WAF RULE DECODED 2026-12-25 (owner's
# pointer to the canonical python UA): daten-bw's F5 does NOT demand a
# browser signature — it 403s UNKNOWN-BOT tokens ('*crawler*', bare curl)
# while harvester tokens PASS: ckanapi/3.0, ckan-harvest, govdata-
# ckanharvester, and our renamed agent
# datencafe-ckanharvester/1.0 (+https://daten.cafe — the project's own
# reachable host, owner call 2026-12-25) all answer 200 (probed live). The crawler
# identity is THAT string now (S_CRAWL_CRAWLER_USER_AGENT; also the WFS
# mimetype probe in pgCorpusLib) — bw crawls run 403-free WITHOUT any
# browser handling, as honest metadata harvesters. Fallbacks stay dormant
# for a WAF that later demands browsers: the 3-step escalation ladder
# (cookies browser-UA headers HTTP/2) and the config profile
#   [CRAWL] ua[<portal>] = browser   (start the ladder at the browser tier)
# documented in config.ini.example; readi/ka-tp unaffected. So to answer
# the 'client id' idea: no credential scheme exists or is needed — the
# token-conform harvester agent IS the machine access.

# daily maintenance (crontab, e.g. /etc/cron.d/datencafe-crawl — crawl by
# root url from config.ini [CRAWL]; no --prune: deletions stay a review
# decision; BW's WAF still answers 403 once per request before the browser-UA
# retry succeeds, so a failed bw crawl must not kill the later portals —
# hence chained with ';' not '&&'):
#   17 5 * * * cd <repo> && { php tools/ckanCrawl.php --portal readi; \
#     php tools/ckanCrawl.php --portal ka-tp --location karlsruhe; \
#     php tools/ckanCrawl.php --portal bw; true; } >> /var/log/datencafe/crawl.log 2>&1

# WARNING (ka-tp, learned 2026-12-16): NEVER refresh ka-tp from the March
# harvest file with pgImport --sync — items1-normal-karlsruhe.json is a
# frozen snapshot and re-writing it over a live-crawled corpus reverts the
# live metadata (it happened once and needed a re-crawl repair). ka-tp
# refreshes go through tools/ckanCrawl.php only; file syncs are retired for
# bw as well (2026-12-25: its API is live again under the /ckan prefix) —
# all three portals refresh through tools/ckanCrawl.php.

# INDEX TABLE: agent_docs was renamed to datasets (2026-12-16); indexes
# follow (datasets_pkey / datasets_title_trgm / datasets_notes_trgm /
# datasets_embedding_hnsw).
```

### 3. Use in the app and in tests

- `[DB]` + `[SEARCH]` in `config.ini` (see above). Query embeddings use
  the `[LOCAL]`/`[REMOTE]` `emburl` of the calling tier at request time.
- Point the agent at a sample store while testing: the `search_datasets`
  tool calls `agentSearch.php` **by default** (DB-first, owner decision
  2026-12-15: the indexed database is searched first; `where: "portal"`
  queries the live CKAN portal only when the user explicitly names it,
  e.g. "was gibt es im Portal von …"). On `agentSearch.php` failure the
  client degrades back to live keyword search with a note. Query embed and
  the hybrid query happen server-side; all the browser sees is bounded
  results.
- Vector search is reachable only when logged in (`agentSearch.php` is
  JWT-gated like the other `/php` endpoints).
- Quick round trip without the browser (index seeded via §2, default
  weights):

  ```bash
  php tools/pgImport.php --from-bin /tmp/opencode/agentStore   # or --csv ...
  TOKEN=$(php -r '...your corsProxyLogin-style token...')       # any valid datencafe JWT
  curl -X POST http://127.0.0.1:80/php/agentSearch.php \
       -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
       -d '{"query":"Luftqualitaet Karlsruhe Feinstaub","rows":3}'
  # -> {"status":"ok","backend":"pg","results":[{...,"license":"https://...
  #     ","license_label":"CC BY 4.0","location":null,"geo":null,
  #     "crawled_at":"2026-03-17 12:00:00+01","date":"...","latest":"...",
  #     "similarity":0.72,"vector_score":0.74,"trigram_score":0.71}, ...]}
  # similarity = (vectorWeight*vector_score + trigramWeight*trigram_score)
  #              / (vectorWeight + trigramWeight); the metadata keys are
  #             always present, null when the row carries none (the bw
  #             corpus: crawled_at stamped, license/location/geo NULL)
  ```

### 3a. Facet filters, facets metadata and related modes
(add-faceted-dataset-search change, dcaf corpus 2026-12-16;
agent-pane-reset-scope-chips re-organized the pane chip area 2026-12-20)

**Pane chip area** (one compact row above the assistant input): one
kategorie chip per search scope — "Portal (Datenbank)" (indexed corpus,
default), "GovData (live)" (live CKAN) and "Genesis" (destatis live) —
plus the reset chip. The DB location/group facet chips stay (counts
once per session); the former portal-value facet row, the live format
chips, the govdata organization chips AND the structured-data chip are
removed from the pane (structured-only-search, 2026-12-26: searching is
STRUCTURED-ONLY unconditionally — the server restricts DB result sets
to the loader-backed kinds csv/json/geojson/xlsx/shapezip/wfs
(`dataset.structuredSearchKinds`), the GovData live scope OR-unions the
same kinds into the fq without a toggle, `.txt` rows are excluded from
search per owner decision, and the client-side narrowing + the
`structuredDropped` echo are gone). Scope state rides the deterministic
chip-merge contract (explicit tool arguments win) and the bounded
context anchor line names the scope (`scope=…`) only.

**Pane session lifecycle**: clearing the flow (wastebin tool, invalid
node, failed story) and loading a flow from JSON reset the agent store
(in-flight run aborted first, messages/plan/trace cleared, fresh
greeting) and the filter store — the conversation belongs to the design;
agent edits and the pane undo never reset it.

The index is structured: 11,310 documents over bw (9,982) / ka-tp (788) /
readi (540), 13 CKAN groups, 8 mapped locations (karlsruhe 788, ettlingen
237, bretten 126, rastatt 65, baden-baden 37, bruchsal 18, rheinstetten
15, stutensee 14), 2,361 packages, 571 duplicate groups. The search
endpoint addresses that structure additively — legacy three-field requests
behave unchanged (verified side-by-side against the HEAD endpoint).

**Facet filters** (`agentSearch.php` request): `portals`, `locations`,
`groups`, `packages` (string arrays, ≤12 values; OR within a field, AND
across fields; legacy `portal` string AND-joins `portals`). Filters are
hard conditions inside the ANN pool AND the rerank query; malformed input
answers 400 naming the field.

**Facet metadata**: `facets: true` adds a top-level `facets` object;
`rows: 0` + `facets: true` is a facets-only bootstrap (no ANN query, no
embedding call — the pane requests chip values this way, once per
session). Portal/location/group facets carry `{value, count}` (cap 20,
count-ordered, name tie-break), each honoring every OTHER filter field
(own dimension excluded, like CKAN `facet.field`); `facetPackage` +
match string returns a bounded package typeahead (≤10 entries with a
sample title; empty match → `[]`).

```bash
TOKEN=$(php ... )   # as above
curl -X POST http://127.0.0.1:80/php/agentSearch.php \
     -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
     -d '{"query":"Kindergarten","rows":2,"locations":["karlsruhe"]}'
# -> results restricted to location karlsruhe across portals
curl -X POST http://127.0.0.1:80/php/agentSearch.php \
     -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
     -d '{"query":"","rows":0,"facets":true}'
# -> {"status":"ok","results":[],"facets":{"portals":[{bw 9982},{ka-tp 788},
#     {readi 540}],"locations":[8 cities with counts],"groups":[13 slugs],
#     "packages":[]}}
curl ... -d '{"query":"","rows":0,"facets":true,"facetPackage":"spielplatz"}'
# -> packages facet: <=10 values (spielflachenversorgung 6, spielplatze 1,
#    ...) under the other active filters
```

**Related modes** (`agentRelated.php`, JWT-gated, no embedding endpoint —
uses the seed row's stored embedding): body `{id, mode, rows? ≤6,
portals?/locations?/groups?/packages?}` — `id` is a document id from a
previous search result.

- `siblings`: other resources of the SAME CKAN dataset (same `dataset_id`,
  fallback same portal+package), ranked by cosine distance to the seed —
  complementary formats of one dataset.
- `similar`: nearest neighbors with cosine ≥ `[SEARCH] relatedMinSimilarity`
  (default 0.55), excluding the seed's own dataset and duplicate group —
  topical alternates, never copies.
- `equivalents`: exact copies via `dup_groups` FIRST, then title twins
  (title word-similarity ≥ 0.55, blended 0.5·trigram + 0.5·vector) in a
  different portal or location, best match per portal+location — the
  "gleiche Kennzahl für Stadt A vs. Stadt B" teaching move. Area filters
  that would exclude the seed answer 400; unknown seed ids answer 404.

```bash
curl -X POST http://127.0.0.1:80/php/agentRelated.php \
     -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
     -d '{"id":"ka-tp:freies-parken:bdc0b0d0f8b5","mode":"equivalents","rows":3}'
# -> bw copies first (dup_count 3), then title twins with related_score
```

**Filter chips in the pane** (`AgentPane.vue`): portal single-select +
location/group toggle chips with corpus counts, one "reset" chip; values
bootstrap once per session from the facets mode. Toggling a chip scopes
the next `search_datasets` call deterministically (client injection,
`searchFilters.ts` store; explicit tool arguments override chips; the
active scope appears as one bounded `ACTIVE FILTERS` line in the system
context). Search results group per dataset in the chat (one card per
package; sibling formats ride inside the card as `variants`), and cards
carry `location` / `dupCount` / `related` + `relatedScore` metadata.

**Credits**: the facet/related mechanics follow published patterns —
ParadeDB `pg_search` (in-Postgres faceting), Supabase's hybrid-search
guidance (filter-partitioned vector+lexical fusion), CKAN
`package_search` facet semantics (count-under-filters,
own-dimension-exclusion), pgvector's HNSW/index-filter behavior, and the
community facet-widget conventions (Solr/Meilisearch/Typesense).
Concepts only, no copied code — see the README "Credits & Prior Art"
section for links and licenses.

**Out-of-scope notes for the next agentChat change** (from the
2026-12-15/16 interaction log): deduplicate the model fallback chain (an
unknown model name was retried as its own fallback before moving on) and
give the pane a distinct "model not found" message.

### 4. CKAN keyword search (no index needed)

`package_search`/`package_show` ride the phase-05 transport: direct fetch
→ `corsProxy` (hosts must be allow-listed in `access.ini [PROXY]` — see
`access.ini.example`).
## Node knowledge (getCatalog)

The catalog digest carries per-node `label` + `info` (localized from
`nodeTypes.json`), the bounded machine-oriented `function` description
(2026-12-19, pandas/SQL/NumPy operational style — the agent's semantic
source of truth; per-class status in `docs/node-function-review.md`), and
the declared `inputs` — the model plans from this
instead of guessing. The configurability classes the `info` texts encode
(review 2026-12-12, all implemented classes):

| class | input ports | options |
|---|---|---|
| `loadcsv`, `loadjson`, `loadgeo`, `loadexcel`, `loadtext`, `loadshapezip`, `loadwfs`, `geoappend`, `randomgen`, `realtime`, `datainfo` | none / A (geoappend: A+B) | **immediately** (static options, e.g. url, cols, run; loadshapezip/loadwfs = advanced geo sources, loadwfs = url then layer) |
| `lineplot`, `barplot`, `scatterplot`, `histoplot`, `linregress`, `kmeanscluster`, `pointmap`, `renamecols`, `joindata`, `grpitems`, `aggvalues`, `bagofwords`, `selrows`, `selvalues` | A [B] | **only after data is connected** (built from the live schema — read `getState`) |
| `tableplot`, `wordcloud`, `addrows` | A [B] | **none** — these render/stack as-is and cannot be configured |

Encoding note (2026-12-19, loader UTF-8 normalization): all file loaders
decode text umlaut-safe — bytes decode strict UTF-8 first and fall back to
windows-1252 — so latin-1 portal files expose CORRECT umlaut column names
through `getState`/`getPreview`/`peek_dataset`. Agents must copy column
names from the live state exactly; mojibake (`Ã¶`-style) in older transcripts
came from pre-normalization loads.

Capability reminders for planning (2026-12-14, SQL-style catalog texts):
`grpitems` emits the DISTINCT values of one column — it is the value-list
helper for `selrows` port B, **not** an aggregation (`aggvalues` is the
GROUP BY node: per-column roles `Group`/`Ignore`, numeric-only
aggregates `Sum`/`Count`/`Min`/`Max`/`Mean`/`Median`, node-level `fillna`
option with `0`/`Backfill`/`Forwardfill` — default `0` — that fills missing
values in every aggregate column before the aggregate). `joindata` is the
single two-input combine node (fold of the former separate combiner):
method `keys` (default) merges on First/Second key columns (inner/left/
outer), method `index` combines columns row-aligned over the row position
(both inputs required, identical row counts AND identical key order, no
join key); neither method aggregates nor creates constant/literal columns.

Text-pipeline reminders (2026-12-19, 0.8): `loadtext` loads a plain .txt
file (URL or upload) as a single `line` string column — empty/whitespace
lines are dropped and non-UTF-8 files (latin-1/windows-1252) are decoded
automatically. `bagofwords` joins the selected text column into ONE corpus
and publishes `word`+`count` sorted descending; its **port B is an optional
stopword input** (one stopword per row of the first column, case-insensitive,
umlaut-safe) — recomputes on either port's republish. `wordcloud` renders
that word/count frame on a rectangular pane canvas with PNG export and takes
no options.

Recipe facts corrected against the `function` texts (2026-12-19): `pointmap`
self-configures but is NOT option-less (`color`, `text1-3` refine colours and
popups); `randomgen` has no seed option and each tick REPLACES the whole
table; `datainfo`'s output is a statistics frame (Type + one column per
input column), not the input data. `docs/node-function-review.md` tracks
status and the flagged classes (`realtime` shared static stream state,
`pointmap` interaction details).

Empty `options` in `getState` after connecting data means "not
configurable"; `configureNode` refuses such attempts naming the fact.

Note (2026-12-14): the node context menu offers **peek for every node** —
the preview seam reads the published store data (configless publishers like
gpcopy/gpmerge included); unpublished nodes show the bounded no-data state.

The search stage presents **every** candidate `search_datasets` returned
as a dataset card (one recommendation marked), never a single pick.

## Recipes (skills layer, first use 2026-12-12)

Curated procedures live in committed locale JSON
(`src/assets/agent/recipes.{de,en}.json` — English base, German override,
same merge policy as the prompts). Format, adding rules and the roadmap
to real MCP skills are documented in
[agent-skills.md](agent-skills.md). Two bounded read-only tools surface
them:

- `list_recipes` → id/title/summary of each recipe
- `get_recipe {id}` → goal, ordered steps, notes (unknown ids are refused
  with the valid ids, like the other validation errors)

The first recipe, `filter-by-data-class`, encodes the owner flow
csv → `selvalues` ("Gruppenwerte auswählen": distinct values of one column —
the data classes) → SelectRows port B → filter `mode/columns/filter` →
chart ordered by year. New recipes are added by editing the JSON — no code
(this started the recipe idea noted in the phase-08 handover; the loop
feeds on verified live sessions).

Recipe `points-from-table` (2026-12-16, live session: RegioMovePort POI
Excel) builds point maps from tabular coordinate columns for both input
shapes — one table holding properties AND coordinates (same source wired
to both geocreate ports) or two separate files (one loader per port; rows
pair positionally). Steps: preview first (which column is latitude; the
units-row trap), wire both ports, configure `lat`/`lon`/`crs` only after
both feeds, then `pointmap`. Non-numeric coordinate rows are skipped with a
per-node warning (`meta.warning`, readable via getState) instead of
suppressing the whole output; the pointmap auto-centres on the rendered
collection's bounding box (fix 2026-12-16 - the view used to be pinned to
Karlsruhe) and re-fits only on new collections, keeping manual pan/zoom
across re-renders.

Two node-level guarantees from the same live session: signal bookkeeping
is per (signal, port), so one source genuinely feeds **both** geocreate
ports (before, the second `msgOn` of the same signal name was silently
dropped and port B looked unfed forever); and a re-imported design with
empty coordinate selections never guesses the first column as coordinates —
it warns "coordinate columns not configured" until lat/lon are configured
explicitly. Single-edge removal detaches only the removed port
(`msgOff(signal, port)`); node removal stays a full detach.

The printable story (PDF round trip) carries the full Assistenz-Protokoll
as Du/Assistenz pairs — the tasks-only print dropped all replies (owner
report 2026-12-16) — and reply records hold up to 4000 characters so real
summaries print unclipped. The print paginates the full document (print
media resets the fixed-height shell panes; story + protocol, resource
information, Workflow image and every Display node), assistant replies
render as markdown via the pinned `marked` parser (task lines stay escaped
plain text), and story metadata prints flattened: VaSelect option objects
in legacy documents are normalised to scalar strings at the store boundary
and in `UserStore.setCategory/setTags`, empty values print as a dash — no
`[object Object]` leakage (owner PDF report 2026-12-17). Export artifacts
(PDF workflow image, screenshot PNG) always render in the light palette.

Empty rows and columns of real sheets (the POI export carries 9,351 of
9,447) never reach the loader: xlsxreader 0.2.0 strips fully-empty
rows/columns upstream (empty cells inside the published data are kept), and
`loadexcel` carries no drop option or warning of its own. geocreate still
skips null/empty coordinate cells (no (0,0) "Null Island" markers).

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
npx vitest run tests/agentTools.test.ts    # manifests, gating, invalid actions,
                                           # tool-call extraction (tagged, fenced,
                                           # bare JSON, prose chatter)
npx vitest run tests/agentPrompts.test.ts  # locale contract, no-code-prompts
npx vitest run tests/agentDegradation.test.ts  # no-proxy degradation
npm test && npm run typecheck              # full suite
```

### Real-API tests (live OpenAI-compatible endpoints)

`tests/realProvider.test.ts` runs against an actual provider — it skips itself
when no endpoint is reachable (CI stays green). Tool handling must be
provider-independent: native `tool_calls` (Ollama /v1, hosted) AND text-mode
(tagged `<toolcall>`, fenced or bare JSON, prose chatter) are both extracted
and executed; servers that refuse the tool payload (HTTP 400, e.g. models
without tool templates) let the client retry without tools.

```bash
# against the machine's Ollama (default; capability-probed model pick):
AGENT_API_TEST_FORCE=1 npx vitest run tests/realProvider.test.ts

# against an llama.cpp server or a hosted endpoint:
AGENT_API_BASE=http://127.0.0.1:8080 AGENT_TEST_MODEL=granite-4.1-3b-Q8_0   AGENT_API_TEST_FORCE=1 npx vitest run tests/realProvider.test.ts
```

### Real-MODEL session harness (staged flow end to end)

`tests/agentModelSession.test.ts` joins the two harness halves: the real
`useAgent` run loop (greeting, anchors, write gates, salvo/repeat guards,
write-loop guard, trace) against a REAL OpenAI-compatible endpoint, replaying the staged
conversation — peek (fixture CSV), plan card (envelope-tolerant), typed-"ok"
inertness, chip-gated multi-round build — and asserting the RESULT design on
a stateful fake workspace with production option/port semantics. Portal and
peek traffic is fixture-routed; only the model endpoint is real. It also
carries a log-only drift probe (direct-build temptation + the datainfo
recipe trigger). One command per model (key stays in the env — never in the
repo):

```bash
AGENT_API_BASE=https://api.deepinfra.com/v1/openai \
AGENT_TEST_MODEL=Qwen/Qwen4-35B-A3B \
AGENT_API_KEY=<from the git-ignored config.ini [REMOTE]> \
npx vitest run tests/agentModelSession.test.ts 2>&1 | tee /tmp/opencode/vitest-last.log
```

Skips cleanly without `AGENT_API_BASE` (offline suite unaffected). Model
comparison records live in `docs/agent_model_eval.md` (owner decision
2026-12-13: Qwen4-35B-A3B is the runtime `[REMOTE]` default).
