# Tasks — add-genesis-live-search

## 1. Credential + API verification

- [ ] 1.1 `deployment config.ini` (NOT committed): add `[GENESIS]` section with the registered account's username/password; document the section in `docs/agent-assistant.md` (deployment tiers note). The API facts are ALREADY verified with the account (design.md digest: header transport via `logincheck` Code 0, `data/table` `Object.Content` CSV text, `data/tablefile` ZIP flat file with 6 head lines, catalogue/metadata/data Code 15 without headers, no paging, concurrency policy) — implementation re-runs `logincheck` only as an at-deploy sanity check.
- [ ] 1.2 Categories verified (2026-12-20): `Tabellen` + `Statistiken` work; `Zeitreihen` empty, `Variablen` → Code 22. Fix the enum in the tool schema + dispatch accordingly (Tabellen default, Statistiken optional) and note the Code 22 passthrough.
- [ ] 1.3 `data/tablefile` layout verified (ZIP → one flat-file CSV, 6 head lines, `;`, decimal commas, `.`=missing, `Content-Type: application/zip`, NO CORS on this endpoint). The implementation task is the head-strip/unzip in `genesisData.php`; confirm the `quality`/`stand` parameter defaults during the first table download.

## 2. Frontend live search (browser-direct)

- [ ] 2.1 `src/assets/datasets.template.json`: add the `destatis` portal entry `{id:"destatis", name:"Statistisches Bundesamt (GENESIS-Online)", url:"https://genesis.destatis.de", api:"https://genesis.destatis.de/genesisWS/rest/2020", type:"genesis"}` (CRLF-safe patch).
- [ ] 2.2 `src/services/agentTools.ts`: add `destatisSearch(portal, query, opts)` — urlencoded POST to `find/find` WITHOUT credentials (anonymous; direct `fetch`, fallback to the same-origin `genesisApi.php` passthrough when the deployment provides it), map rows to the genesis-live contract, bound note when `results.length == pagelength`, warning passthrough (`Status.Type:"Warnung"`), explicit error mapping of `Status` codes (Code 15 → "GENESIS-Zugang fehlt: Registrierung/Deploy-Konfiguration").
- [ ] 2.3 `src/services/agentTools.ts`: extend `ckanSearch()` dispatch on `type` (`genesis` → `destatisSearch`), add the optional `category` tool argument to `search_datasets` (genesis-only, default `Tabellen`, enum from task 1.2) and keep GovData/DB paths byte-identical.
- [ ] 2.4 Provenance guardrails: genesis search rows carry NO url; `noteResultUrls` untouched; test that a genesis result does NOT seed `urlProvenance`.
- [ ] 2.5 Unit tests (`tests/genesisLiveSearch.test.ts`): portal routing (canonical host), 415→urlencoded contract, row mapping + `search:"genesis-live"`, category/language params, bound note, no-DB-fallback on API failure, no provenance seeding.

## 3. Data path (get_genesis_data + PHP endpoint)

- [ ] 3.1 `public/php/genesisData.php` (new, JWT-gated like `agentSearch.php`): services `meta|data|file`; POSTs to the gated destatis services sending `[GENESIS]` credentials from deployment `config.ini` as HTTP headers `username`/`password`; parse `data/table` (`Object.Content` CSV text) for the preview; unzip `data/tablefile` and strip the 6 flat-file head lines to serve the clean loader CSV (`service=file&name=<code>&language=de`); FS cache per md5(params) with bounded TTL; serialize destatis calls (server policy: >3 parallel / >15 min are killed); never emit credentials; config-based (pattern: `config.ini` + `access.ini`).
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
