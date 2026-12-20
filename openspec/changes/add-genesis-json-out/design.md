# Design — add-genesis-json-out

## Verified API facts (2026-12-20, live on 82111-0010 + 61111-0001)

| probe | result |
|---|---|
| `data/tablefile format=flatcsv` | **Code 24** "Das angegebene Format wird nicht unterstützt" — the remembered `flat-csv` format does not exist |
| `data/table` with `format=datencsv`/`csv`/`flatcsv` | all Code 0, byte-identical `Object.Content` (the format key is ignored for this output) |
| `data/tablefile format=datencsv` (our current) | head rows 1-7: `Tabelle:` line, 4 title/unit lines, `;Bundesländer;Bundesländer;…` (×16 identical), `;Baden-Württemberg;Bayern;…` (real labels) — data rows `1991;243370;…` follow |
| `data/tablefile format=csv` | identical EXCEPT the Merkmal name appears ONCE (`;Bundesländer;;;;;;;;…`) — still not loader-friendly |
| `data/table` JSON `Object.Structure` | Merkmal level only (Columns=[DLAND "Bundesländer" Values:"16"], inner Structure empty even with `structureinformation=true`) — there is no per-column label JSON |
| `data/tableblock` | 404 — not part of the REST 2020 family |

Conclusion: no API-side JSON-with-columns exists for arbitrary tables;
the bridge must normalize.

## Head algorithm (feeding the json service, one helper)

```
lines = split(csv)
i     = line index of the "Tabelle:" line (0)
meta  = lines with a NON-EMPTY first cell, after "Tabelle:", that are
        not data (they carry no ';'-separated values in col0)
data0 = first index > i where lines[k][0] is non-empty  // 1991 ;…
head  = lines[i+2 .. data0-1] all of which start with ';'  // 2 rows observed
```
- `head[-1]` = the label row candidates. `head[0]` = the name/caption row.
- If `head[0]` has exactly ONE distinct non-empty value beyond col0
  (`Bundesländer` — either rendered ×16 or once+empties): that value is
  the Merkmal name `M`; header column k = `M (label_k)` for non-empty
  label_k, else the plain value. col0 stays `Zeile`.
- Else: current merge (names from `head[0]`, captions `(caption)` from
  `head[-1]`).
- Data = `lines[data0..]`, footer cut at `___`/`©`/`Stand:` lines.
- Number of head rows is data-driven (2 observed shapes), NOT the
  fixed 6-line rule; rows/columns/preview derive from the same parse.

## Service surface

- `?service=json` is the ONLY file-emitting service (owner decision
  2026-12-20: JSON only for genesis) and is OPEN (the loader's direct
  GET carries no Authorization; same doctrine: public derived destatis
  data, strict `code`/`language` whitelist, no proxy surface). The
  former `?service=file` CSV streaming is removed (explicit service-list
  error); `?service=data` keeps the danfo-agnostic preview envelope; the
  head helper feeds ONLY the json service now.
- Response = a bare RECORD ARRAY (one object per row, column names as
  keys, dflib `DataFrame(parsed)` ingests it natively — the app's
  DataFrame class (dflib) does NOT take an envelope object; verified
  live + in node with the repo's exact dflib 0.2.0):
  `[{"Zeile": "1991", "Bundesländer (Baden-Württemberg)": "243370", …}]`
- `genesisCall()`/gate/flock unchanged (add-proxy-domain-gate layer).

## Client wiring

- `get_genesis_data` sets `loaderUrl`/`url` to
  `…/genesisData.php?service=json&name=<code>&language=<de|en>`; the
  `loadjson` node ingests the record array with zero loader changes
  (`LoadJson` does `DataFrame(parsed)` — dflib's record input; `LoadJson`
  already refuses GeoJSON to the right loader). Metadata (title/
  attribution) rides the `data` service answer; the loadjson options set
  attribution client-side as with every other loader.
- Prompts: `get_genesis_data` description says "matching loader node
  (json)" instead of naming `loadcsv`; provenance wording unchanged.

## Docs

`docs/agent-assistant.md` bridge section: service list gains `json`
(open, danfo shape); the wide-Merkmal note replaces the "6 head lines"
wording; `config.ini.example` needs no change.

## Verification

1. Harness: `php -l` on the touched files; live probes for both table
   shapes through the local php server.
2. Live smoke (local php -S + minted dev JWT):
   - `82111-0010` `service=json` → bare record array, 35 records × 17
     keys (`Zeile` + `Bundesländer (Baden-Württemberg)` …
     `Bundesländer (Thüringen)`), Thüringen 1991 = 17185 (owner's
     missing column, now its own column), no label-row pollution.
   - Ingestion = the app's own dflib 0.2.0 constructs
     `DataFrame(records)` on both payloads (node): 35×17 / 35×3, dtypes
     string (decimal-comma strings — same semantics as the CSV path
     had), Thüringen column present.
   - `61111-0001` `service=json` → 35 records × 3 keys, first
     record `1991 / 61,9 / .`, last `2025 / 121,9 / +2,2`.
   - `service=file` → explicit service-list error (405 open-gate for
     GET, 400 named list for POST); 401/400 paths still enforced.
3. Browser E2E (vite dev + playwright app runtime): `peek_dataset` on
   the json loader URL → `format: json`, columns = 17, 3 sample rows;
   `configureNode` provenance acceptance unchanged.
4. Client suite 510 + tsc + build stay green (tool result shape adds
   keys only).
