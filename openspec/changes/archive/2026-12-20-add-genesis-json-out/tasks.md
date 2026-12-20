# Tasks — add-genesis-json-out

> Prerequisite: builds on `add-proxy-domain-gate` (branch cut from there
> — the genesis bridge + gate live on this line, deviation to the
> main-branch bootstrap rule as before).

## 1. Bridge

- [x] 1.1 `public/php/genesisData.php`: replace `genesisCleanFlatfile()` with the data-driven head algorithm (data rows = first non-empty-col0 line after `Tabelle:`; `;`-led head rows collected; Merkmal/category row = a head row with exactly ONE distinct non-empty value beyond col0 → header `M (label)`; else names+captions merge; data-driven row count replaces the fixed 6-line rule) — one helper feeding the json service.
- [x] 1.2 `?service=json` REPLACES `?service=file` (owner decision: JSON only for genesis): params `name`, `language` (strict whitelist), open (no JWT) like the retired file service; answers a BARE RECORD ARRAY (one object per row, column names as keys — dflib `DataFrame(parsed)` record input, no loader change); the `file` case answers the explicit service-list error, its CSV streaming helper is removed.
- [x] 1.3 Header comment + docblock updates: service list `find|data|meta|json`, the "6 head lines"/"flat-file strip" wording retires (data-driven, json only), wide-Merkmal note.

## 2. Client

- [x] 2.1 `src/services/agentTools.ts`: `get_genesis_data` loaderUrl/url → `service=json`; keep the preview mapping (service=data) unchanged.
- [x] 2.2 `src/assets/agent/prompts.{de,en}.json`: `get_genesis_data` description names the matching loader node (json) instead of `loadcsv`.

## 3. Docs

- [x] 3.1 `docs/agent-assistant.md`: bridge `json` service (open, danfo shape, the ONLY file-emitting service; `file`/CSV retired) + wide-Merkmal note (82111-0010 anatomy); retire the fixed-6-lines sentence.

## 4. Verification

- [x] 4.1 `php -l` on touched php files; `npx vitest run`; `npx tsc -p tsconfig.json --noEmit`; `npm run build`.
- [x] 4.2 Live smoke (local php -S + dev JWT): 82111-0010 json → 35 records × 17 keys (`Zeile` + 16 `Bundesländer (…)`, Thüringen 1991 = 17185); dflib 0.2.0 constructs `DataFrame(records)` on both payloads in node (35×17 / 35×3, string dtypes); 61111-0001 json → 35 records × 3 keys (1991/61,9/. … 2025/121,9/+2,2); `service=file` → explicit service-list error; 401 paths still enforced.
- [x] 4.3 Commit to the topic branch (no push — the user pushes), tick tasks; archive after the verification list is green.


## Apply notes (2026-12-20, this session)

- Landed as specced, plus two live-verified corrections folded into the artifacts BEFORE the archive:
  1. The tablefile ZIP flat file carries a UTF-8 BOM before `Tabelle:` (the data/table Object.Content text does not) — the parser strips it (first smoke round errored with the named message).
  2. `DcNode.dfd.DataFrame` is dflib 0.2.0, NOT danfo: `DataFrame(parsed)` with a `{data,columns}` envelope object would mis-parse as a column map — the loader payload is a BARE RECORD ARRAY (one object per row, column names as keys). Proven in node with the repo's own dflib on the real payloads: 35x17 (Thüringen as its own column, 17185) / 35x3, string dtypes (decimal comma stays, same as the CSV path had).
- Retired `service=file` answers two-stage explicit errors (GET -> 405 naming the only open json service; POST passes the JWT gate then the named 400 list).
- Suite 510/0 (genesis tests now ride loadjson + the record-array loaderUrl), tsc 0, build clean.
