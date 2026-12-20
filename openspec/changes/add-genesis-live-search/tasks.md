# Tasks — add-genesis-live-search

## 1. Credential + API verification (gated services)

- [ ] 1.1 `deployment config.ini` (NOT committed): add `[GENESIS]` section with the registered account's username/password; document the section in `docs/agent-assistant.md` (deployment tiers note). With real credentials, POST `metadata/statistic` (name=61111) and `data/table` (name=61241-0001, values/format params) and record the exact JSON envelope shapes in the skill/references note for the implementation.
- [ ] 1.2 Verify `category` enum live with real/anonymous creds against `genesis.destatis.de` (Tabellen, Statistiken, Zeitreihen, Variablen — 404 vs Code-0 tells) and fix the enum in `src/assets/datasets.template.json` dispatch + tool schema description accordingly.
- [ ] 1.3 Verify the `data/tablefile` CSV layout (flat file format, delimiter/encodings, `Content-Disposition` + `Was-Automatically-Transposed` header exposure) and confirm `data/table` JSON cell-count limits for the bounded preview.

## 2. Frontend live search (browser-direct)

- [ ] 2.1 `src/assets/datasets.template.json`: add the `destatis` portal entry `{id:"destatis", name:"Statistisches Bundesamt (GENESIS-Online)", url:"https://genesis.destatis.de", api:"https://genesis.destatis.de/genesisWS/rest/2020", type:"genesis"}` (CRLF-safe patch).
- [ ] 2.2 `src/services/agentTools.ts`: add `genesisSearch(portal, query, opts)` — form-urlencoded POST to `find/find` (direct `fetch` with Origin-CORS, fallback to the same-origin `genesisApi.php` passthrough when the deployment provides it), map rows to the genesis-live contract, bound note when `results.length == pagelength`, explicit error mapping of `Status` codes (Code 15 → "GENESIS-Zugang fehlt: Registrierung/Deploy-Konfiguration").
- [ ] 2.3 `src/services/agentTools.ts`: extend `ckanSearch()` dispatch on `type` (`genesis` → `destatisSearch`), add the optional `category` tool argument to `search_datasets` (genesis-only, default `Tabellen`, enum from task 1.2) and keep GovData/DB paths byte-identical.
- [ ] 2.4 Provenance guardrails: genesis search rows carry NO url; `noteResultUrls` untouched; test that a genesis result does NOT seed `urlProvenance`.
- [ ] 2.5 Unit tests (`tests/genesisLiveSearch.test.ts`): portal routing (canonical host), 415→urlencoded contract, row mapping + `search:"genesis-live"`, category/language params, bound note, no-DB-fallback on API failure, no provenance seeding.

## 3. Data path (get_genesis_data + PHP endpoint)

- [ ] 3.1 `public/php/genesisData.php` (new, JWT-gated like `agentSearch.php`): services `meta|data|file`; POSTs to the gated destatis services with `[GENESIS]` credentials from deployment `config.ini`; FS cache per md5(params) with bounded TTL; never emits credentials; serves `data/tablefile` CSV as the GET-download variant (`service=file&name=<code>&language=de`) for loaders; `src/private`-free, config-based (pattern: `config.ini` + `access.ini`).
- [ ] 3.2 `src/config.ini.example` / deployment docs: document `[GENESIS]` + the endpoint (no real values committed), including the static-site degradation note.
- [ ] 3.3 `src/services/agentTools.ts`: add the read-only `get_genesis_data` tool (schema: `code` required, `language` optional, `format` fixed csv for the loader URL) calling the PHP endpoint, mapping the bounded preview (≤3 rows × ≤8 columns), rows/columns counts, and `attribution` from the API `Copyright` line; register the returned URL in provenance (`noteResultUrls` covers `url` keys).
- [ ] 3.4 Manifest/descriptions are injected from the prompts JSON (`src/assets/open/open-md.json` / prompt registry pattern) — keep the tool description text in the same place as the other tools, English.
- [ ] 3.5 Unit tests: tool gating without server (explicit error naming the setup), result mapping with a stubbed endpoint, provenance acceptance of the returned URL in `configureNode`, cache-hit behavior (single endpoint call on repeat).

## 4. UI + i18n

- [ ] 4.1 No new chip row (design decision) — verify the existing trace chip shows `N (live)`-style genesis badge via the agent.ts generic live-marker (extend it for `search:"genesis-live"`).
- [ ] 4.2 i18n (de/en): the genesis failure texts land through the tool error (German), any new UI string goes into `src/locales/de.json` + `en.json` consistently.

## 5. Verification + docs

- [ ] 5.1 `npx tsc -p tsconfig.json --noEmit` = 0; `npx vitest run` full suite green; `npm run build` once.
- [ ] 5.2 Live smoke against the real API: anonymous search from the dev server browser session, then (with the deployment creds) one table download through `genesisData.php` and a manual `loadcsv` load in the browser; screenshots into `tmp/`.
- [ ] 5.3 `README.md` "Agent assistant" section: one paragraph on the GENESIS live scope (anonymous search, server-gated data, no import); `docs/agent-assistant.md` service list gains the endpoint + credentials note.
- [ ] 5.4 Commit to the topic branch (no push — the user pushes), tick tasks; archive only after the full verification list is green.
