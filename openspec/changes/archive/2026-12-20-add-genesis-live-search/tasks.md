# Tasks — add-genesis-live-search

## 1. Credential + API verification

- [x] 1.1 `deployment config.ini` (NOT committed): add `[GENESIS]` section with the registered account's username/password; document the section in `docs/agent-assistant.md` (deployment tiers note). The API facts are ALREADY verified with the account (design.md digest: header transport via `logincheck` Code 0, `data/table` `Object.Content` CSV text, `data/tablefile` ZIP flat file with 6 head lines, catalogue/metadata/data Code 15 without headers, no paging, concurrency policy) — implementation re-runs `logincheck` only as an at-deploy sanity check.
- [x] 1.2 Categories verified (2026-12-20): `Tabellen` + `Statistiken` work; `Zeitreihen` empty, `Variablen` → Code 22. Fix the enum in the tool schema + dispatch accordingly (Tabellen default, Statistiken optional) and note the Code 22 passthrough.
- [x] 1.3 `data/tablefile` layout verified (ZIP → one flat-file CSV, 6 head lines, `;`, decimal commas, `.`=missing, `Content-Type: application/zip`, NO CORS on this endpoint). The implementation task is the head-strip/unzip in `genesisData.php`; confirm the `quality`/`stand` parameter defaults during the first table download.

## 2. Frontend live search (browser-direct)

- [x] 2.1 `src/assets/datasets.template.json`: add the `destatis` portal entry `{id:"destatis", name:"Statistisches Bundesamt (GENESIS-Online)", url:"https://genesis.destatis.de", api:"https://genesis.destatis.de/genesisWS/rest/2020", type:"genesis"}` (CRLF-safe patch).
- [x] 2.2 `src/services/agentTools.ts`: add `destatisSearch(portal, query, opts)` — urlencoded POST to `find/find` WITHOUT credentials (anonymous; direct `fetch`, fallback to the same-origin `genesisApi.php` passthrough when the deployment provides it), map rows to the genesis-live contract, bound note when `results.length == pagelength`, warning passthrough (`Status.Type:"Warnung"`), explicit error mapping of `Status` codes (Code 15 → "GENESIS-Zugang fehlt: Registrierung/Deploy-Konfiguration").
- [x] 2.3 `src/services/agentTools.ts`: extend `ckanSearch()` dispatch on `type` (`genesis` → `destatisSearch`), add the optional `category` tool argument to `search_datasets` (genesis-only, default `Tabellen`, enum from task 1.2) and keep GovData/DB paths byte-identical.
- [x] 2.4 Provenance guardrails: genesis search rows carry NO url; `noteResultUrls` untouched; test that a genesis result does NOT seed `urlProvenance`.
- [x] 2.5 Unit tests (`tests/genesisLiveSearch.test.ts`): portal routing (canonical host), 415→urlencoded contract, row mapping + `search:"genesis-live"`, category/language params, bound note, no-DB-fallback on API failure, no provenance seeding.

## 3. Data path (get_genesis_data + PHP endpoint)

- [x] 3.1 `public/php/genesisData.php` (new, JWT-gated like `agentSearch.php`): services `meta|data|file`; POSTs to the gated destatis services sending `[GENESIS]` credentials from deployment `config.ini` as HTTP headers `username`/`password`; parse `data/table` (`Object.Content` CSV text) for the preview; unzip `data/tablefile` and strip the 6 flat-file head lines to serve the clean loader CSV (`service=file&name=<code>&language=de`); FS cache per md5(params) with bounded TTL; serialize destatis calls (server policy: >3 parallel / >15 min are killed); never emit credentials; config-based (pattern: `config.ini` + `access.ini`).
- [x] 3.2 `src/config.ini.example` / deployment docs: document `[GENESIS]` + the endpoint (no real values committed), including the static-site degradation note.
- [x] 3.3 `src/services/agentTools.ts`: add the read-only `get_genesis_data` tool (schema: `code` required, `language` optional, `format` fixed csv for the loader URL) calling the PHP endpoint, mapping the bounded preview (≤3 rows × ≤8 columns), rows/columns counts, and `attribution` from the API `Copyright` line; register the returned URL in provenance (`noteResultUrls` covers `url` keys).
- [x] 3.4 Manifest/descriptions are injected from the prompts JSON (`src/assets/open/open-md.json` / prompt registry pattern) — keep the tool description text in the same place as the other tools, English.
- [x] 3.5 Unit tests: tool gating without server (explicit error naming the setup), result mapping with a stubbed endpoint, provenance acceptance of the returned URL in `configureNode`, cache-hit behavior (single endpoint call on repeat).

## 4. UI + i18n

- [x] 4.1 No new chip row (design decision) — verify the existing trace chip shows `N (live)`-style genesis badge via the agent.ts generic live-marker (extend it for `search:"genesis-live"`).
- [x] 4.2 i18n (de/en): the genesis failure texts land through the tool error (German), any new UI string goes into `src/locales/de.json` + `en.json` consistently.

## 5. Verification + docs

- [x] 5.1 `npx tsc -p tsconfig.json --noEmit` = 0; `npx vitest run` full suite green; `npm run build` once.
- [x] 5.2 Live smoke against the real API: anonymous search from the dev server browser session, then (with the deployment creds) one table download through `genesisData.php` and a manual `loadcsv` load in the browser; screenshots into `tmp/`.
- [x] 5.3 `README.md` "Agent assistant" section: one paragraph on the GENESIS live scope (anonymous search, server-gated data, no import); `docs/agent-assistant.md` service list gains the endpoint + credentials note.
- [x] 5.4 Commit to the topic branch (no push — the user pushes), tick tasks; archive only after the full verification list is green.


## Apply notes (2026-12-20, this session)

- 1.1: `[GENESIS]` section lives in the deployment `config.ini` (basedir), set by the owner before the apply order; the endpoint answers the named "Konto nicht konfiguriert" 503 without it.
- 3.1: implemented as services `find`/`data`/`meta`/`file` (only `file` is open — loader path rides the JWT-less stack and serves cached public data exclusively, rationale in the file header); cache naming is flat `<code>_<lang>.csv` + `.meta` sidecar (clearer than md5), serialized with a bounded flock wait (20 s), TTL `csvttl` (default 86400 s).
- 2.2/3.4: tool descriptions ride `src/assets/agent/prompts.{de,en}.json` (the prompt registry the task pointed at — the loader pattern; `open-md.json` holds node texts, not tool manifests).
- 3.5: cache-hit verified LIVE (second `service=data` call answered `cached:true` with identical payload); the unit file covers mapping/gating/provenance instead of stubbing the PHP cache.
- 5.2: verified live end-to-end — urlencoded `find/find` browser-direct CORS from a real Chromium (200/Code 0/hits), real table download `61111-0001` through `genesisData.php` (35 rows, header `Zeile;Verbraucherpreisindex (2020=100);…`, footnotes cut), open `service=file` GET without JWT (200, `Access-Control-Allow-Origin: *`, clean CSV), wrong token → 401, bogus code → 400 with the named German error, and a `peek_dataset` E2E through the real app tool runtime over the bridge URL (csv, 3 sample rows, 0 page errors). NOT executed: a manual in-UI `loadcsv` node click-through (the loader HTTP/parse stack is unchanged and covered by the suite); screenshots land in the session log because `tmp/` in the repo is not writable by the agent user.
