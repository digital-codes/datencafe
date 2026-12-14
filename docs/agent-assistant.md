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
| tool registry (14 tools) | `src/services/agentTools.ts` |
| validated write/read seam | `src/services/designOps.ts` (sink registered by `WorkFlow.vue`) |
| chat store + tool loop | `src/services/agent.ts` |
| change journal / undo | `src/services/journal.ts` |
| prompts loader | `src/services/agentPrompts.ts` |
| prompt texts (de/en) | `src/assets/agent/prompts.{de,en}.json` |
| pane | `src/components/agent/AgentPane.vue` (slot: `src/views/WorkPage.vue`) |
| designed datasets template | `src/assets/datasets.template.json` |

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
attaches: nodes (id/classname/options), edges, journal tail — **no data
rows**. The browser sends that field automatically when the design changed
since the last chat request; in-web-root log paths are refused.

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
- `[SEARCH]` — `backend` (`pg` with `dsn`, or `flat` with `flatUrl`).

Auth reuses the datencafe JWT (same accessLib keys/jti mechanics as
`corsProxyExec2.php`, plus the role claim). The proxy is stateless: the
client sends the whole `messages` array per call, so follow-ups work with
zero server-side session state.

## Chat tool loop and stages

The loop is client-side (`services/agent.ts`); the page owns the graph.
Reads run freely; writes (`addNode`, `configureNode`, `connectNode`,
`removeNode`, `revertDesign`) are gated on an approved plan (or single
direct ops). `revertDesign {steps}` is the chat-level undo: it pops the
requested number of journal entries in reverse order through the same
executor as the pane's undo button (agent actor, nothing discarded),
reports exactly which labels it reversed and refuses honestly when the
journal tip is reached or drifted — the model sees real column/state
data after every revert, so it plans "modify" flows against actual state.
`getCatalog` carries per-node knowledge so the model plans correctly:
localized label + description from `nodeTypes.json` (`en`/`de` info texts
state what a node does and whether/when it is configurable — e.g.
tableplot has NO options, charts expose axis options only after data is
connected) plus the declared input ports. `configureNode` sets options by
option id — valid ids, ranges and select choices come from
`getState` (`options[].id/value/current`); unknown ids are refused with
the valid ids listed, an options-less node names that fact, and real
`configure()` failures surface verbatim so the model can self-correct.
The live option widths follow the app's own popover contract (value-pop
nodes take the value array, mixed-pop nodes the JSON string — see
`WorkFlow.vue`).

Stages per prompts JSON: **search → scope → plan → build → review** — the
model presents dataset/plan cards and ends its turn; the user confirms;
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
# small/medium corpora — flat backend (ka-tp scale, verified: ≈3.4k rows)
python3 tools/agentIndex.py \
  --csv  /mnt_cloud/oklab-shared/odd26/DatenPortale/ka-tp/items1-karlsruhe.csv \
  --portal ka-tp --backend flat --out-dir /tmp/opencode/agentStore

# govdata-scale (550 MB, one row per distribution) — pgvector, streamed
python3 tools/agentIndex.py \
  --csv  .../items1-govdata-de.csv --portal govdata \
  --backend pg --out-sql /var/lib/datencafe/agent/agent_index.sql
# then apply agent_index.sql (psql) against a Postgres with
# `CREATE EXTENSION vector;` — table + HNSW DDL are in the SQL header
```

Row selection: rows without title+notes are skipped; `--limit N` builds a
smaller (fast) test index. Where the files land:

| backend | location | contents |
|---|---|---|
| flat (default) | `--out-dir` (e.g. `/tmp/opencode/agentStore`, default `/var/lib/datencafe/agent`) | `vectors.bin` (fp32 row-major), `meta.jsonl` (one JSON doc per row: portal/package/title/notes/url/file/group), `dim.json` |
| pg | `--out-sql` upserts applied to Postgres | `agent_docs` table (`... embedding vector(1024)`, HNSW) |

A flat store is self-contained and safe to park anywhere (an in-tree path
also works, but do not commit it).

### 2. Serve

```bash
python3 tools/flatSearch.py -d /tmp/opencode/agentStore -p 9010   # -d must match --out-dir
curl http://127.0.0.1:9010/          # health: {"status":"ok","vectors":N,"dim":1024}
```

Restart the service after a rebuild (vectors load at startup). Postgres
gone the pg route runs from the DB — no extra service.

### 3. Use in the app and in tests

- `[SEARCH]` in `config.ini`: `backend = flat` + `flatUrl =
  http://127.0.0.1:9010/search` (or `backend = pg` + `dsn`). `[EMBED]`
  serves query embeddings at request time.
- Point the agent at a sample store while testing: the `search_datasets`
  tool calls `agentSearch.php` (`semantic: true`); query embeddings and
  the flat call happen server-side, all the browser sees is bounded
  results. Keyword search works with no index at all (`backend` is only
  consulted for `semantic: true`).
- Vector search is reachable only when logged in (`agentSearch.php` is
  JWT-gated like the other `/php` endpoints).
- Quick round trip without the browser:

  ```bash
  python3 tools/agentIndex.py --csv harvest.csv --portal ka-tp \
    --limit 100 --out-dir /tmp/opencode/agentStore        # fast test index
  setsid python3 tools/flatSearch.py -d /tmp/opencode/agentStore -p 9010 &
  curl -X POST http://127.0.0.1:9010/search -H 'Content-Type: application/json' \
       -d "$(python3 - <<'EOF'
import json, urllib.request, configparser  # run from the repo root
import os
cfg = configparser.ConfigParser()
cfg.read("public/php/config.ini" if os.path.exists("public/php/config.ini")
         else "public/php/config.ini.example")
req = urllib.request.Request(cfg["LOCAL"]["emburl"], data=json.dumps(
    {"model": cfg["LOCAL"]["embmd"], "input": ["Luftqualitaet Karlsruhe"]}).encode(),
    headers={"Content-Type": "application/json"})
vec = json.loads(urllib.request.urlopen(req).read())["embeddings"][0]
print(json.dumps({"vector": vec, "limit": 3}))
EOF
  )"
  ```

### 4. CKAN keyword search (no index needed)

`package_search`/`package_show` ride the phase-05 transport: direct fetch
→ `corsProxy` (hosts must be allow-listed in `access.ini [PROXY]` — see
`access.ini.example`).
## Node knowledge (getCatalog)

The catalog digest carries per-node `label` + `info` (localized from
`nodeTypes.json`) and the declared `inputs` — the model plans from this
instead of guessing. The configurability classes the `info` texts encode
(review 2026-12-12, all implemented classes):

| class | input ports | options |
|---|---|---|
| `loadcsv`, `loadjson`, `loadgeo`, `loadexcel`, `randomgen`, `realtime`, `datainfo` | none / A | **immediately** (static options, e.g. url, cols, run) |
| `lineplot`, `barplot`, `scatterplot`, `histoplot`, `linregress`, `kmeanscluster`, `pointmap`, `addcols`, `renamecols`, `joindata`, `grpitems`, `aggvalues`, `selrows`, `selvalues` | A [B] | **only after data is connected** (built from the live schema — read `getState`) |
| `tableplot`, `addrows` | A [B] | **none** — these render/stack as-is and cannot be configured |

Capability reminders for planning (2026-12-14, SQL-style catalog texts):
`grpitems` emits the DISTINCT values of one column — it is the value-list
helper for `selrows` port B, **not** an aggregation (`aggvalues` is the
GROUP BY node: per-column roles `Group`/`Ignore`, numeric-only
aggregates `Sum`/`Count`/`Min`/`Max`/`Mean`/`Median`, node-level `fillna`
option with `0`/`Backfill`/`Forwardfill` — default `0` — that fills missing
values in every aggregate column before the aggregate). `addcols` is a
row-aligned two-input combiner: both inputs required, row counts must match
exactly, no join key, and it cannot create constant/literal columns.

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
trace) against a REAL OpenAI-compatible endpoint, replaying the staged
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
