# Tasks — add-genesis-json-out

> Prerequisite: builds on `add-proxy-domain-gate` (branch cut from there
> — the genesis bridge + gate live on this line, deviation to the
> main-branch bootstrap rule as before).

## 1. Bridge

- [ ] 1.1 `public/php/genesisData.php`: replace `genesisCleanFlatfile()` with the data-driven head algorithm (data rows = first non-empty-col0 line after `Tabelle:`; `;`-led head rows collected; Merkmal/category row = a head row with exactly ONE distinct non-empty value beyond col0 → header `M (label)`; else names+captions merge; data-driven row count replaces the fixed 6-line rule) — one helper feeding the json service.
- [ ] 1.2 `?service=json` REPLACES `?service=file` (owner decision: JSON only for genesis): params `name`, `language` (strict whitelist), open (no JWT) like the retired file service; answers danfo shape `{"status":"ok","format":"genesis-json","code","language","title","columns","data","rows","attribution"}`; the `file` case answers the explicit service-list error, its CSV streaming helper is removed.
- [ ] 1.3 Header comment + docblock updates: service list `find|data|meta|json`, the "6 head lines"/"flat-file strip" wording retires (data-driven, json only), wide-Merkmal note.

## 2. Client

- [ ] 2.1 `src/services/agentTools.ts`: `get_genesis_data` loaderUrl/url → `service=json`; keep the preview mapping (service=data) unchanged.
- [ ] 2.2 `src/assets/agent/prompts.{de,en}.json`: `get_genesis_data` description names the matching loader node (json) instead of `loadcsv`.

## 3. Docs

- [ ] 3.1 `docs/agent-assistant.md`: bridge `json` service (open, danfo shape, the ONLY file-emitting service; `file`/CSV retired) + wide-Merkmal note (82111-0010 anatomy); retire the fixed-6-lines sentence.

## 4. Verification

- [ ] 4.1 `php -l` on touched php files; `npx vitest run`; `npx tsc -p tsconfig.json --noEmit`; `npm run build`.
- [ ] 4.2 Live smoke (local php -S + dev JWT): 82111-0010 json → rows=35, 17 columns (`Zeile` + 16 `Bundesländer (…)`), numeric rows; 61111-0001 json → rows=35, 3 columns, first row `["1991","61,9","."]`; `service=file` → explicit service-list error; json loader ingestion via the app runtime (`peek_dataset`) → format json + 17 columns; 401/400 paths still enforced.
- [ ] 4.3 Commit to the topic branch (no push — the user pushes), tick tasks; archive after the verification list is green.
