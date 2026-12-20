# Design — add-genesis-live-search

## Verified API digest (probes 2026-12-20, anonymous)

| Aspect | Finding |
|---|---|
| Canonical host | `genesis.destatis.de` (www- variant 307-redirects; use canonical, absolute api in the template) |
| Request form | `POST application/x-www-form-urlencoded` — JSON body → **415 Unsupported Media Type**; GET/SOAP retired 2025-07-15 |
| CORS | `Access-Control-Allow-Origin: <echo of Origin>` + `Access-Control-Allow-Credentials: true`, `Vary: Origin` → browser-direct works from arbitrary origins |
| Envelope | `{Ident:{Service,Method}, Status:{Code,Content,Type}, Parameter:{echo}, Cubes/Statistics/Tables/Timeseries/Variables, Copyright:"© Statistisches Bundesamt (Destatis), 2026"}` |
| Open service | `find/find` — 200 with dummy credentials (`Status.Code 0`) |
| Gated services | `data/table`, `data/tablefile`, `data/timeseries`, `data/cube`, `data/cubefile`, `metadata/table`, `metadata/statistic` → HTTP 401 + `{Code:15, "Sie sind nicht berechtigt …"}` with dummy credentials |
| Non-existent | `find/results`, `find/totalcount`, `category/*`, `download/*`, `metadata/tables`, `metadata/structure` → 404 |
| Paging | `page` parameter is IGNORED by `find/find` (page=1 and page=25 return identical 146-row lists) and no total count is reported; `pagelength` is honored (146 returned when asking 200) |
| Hit shape | `Tables: [{Code:"61111-0001", Content:"Verbraucherpreisindex: Deutschland, Jahre", Time:"", Valid:"true"}]`, `Statistics: [{Code:"61111", Content:"Verbraucherpreisindex für Deutschland", …}]` |
| Language | `language=de` (default) / `en` both answered |
| Sample terms | "Verbraucherpreisindex" → 5 tables at pagelength 5; "preise" → 146 tables at pagelength 200; "Aussenhandel" → 51 |

Implementation-time verification items (tasks): remaining `category`
enum values, the exact `data/table` JSON row/column structure and the
CSV flat-file layout (`data/tablefile` attachment; see the official
"Strukturänderungen am Flatfile-CSV-Format" ZIP) — all require real
credentials and hence belong to apply, against the registered account.

## Architecture

```
search_datasets(portal:"destatis", query, category?, language?)
        │  browser-direct POST genesis.destatis.de REST 2020 find/find
        │  (anonymous; fallback: genesisApi.php passthrough when present)
        ▼
 rows {portal:"destatis", id, datasetId, title, time, valid,
       search:"genesis-live"}  (+ bound note; NO url → no provenance)

get_genesis_data(code, language?)
        │  GET /php/genesisData.php?service=…&name=…&format=…   [JWT]
        ▼  server: config.ini [GENESIS] creds → POST to destatis
           metadata/statistic (verify) + data/table (preview)
           cache per md5(params) in php private tmp dir, bounded TTL
        ▼
 {url, rows, columns, time?, attribution, licenseHint}
        └→ model: addNode(loadcsv) + configureNode(url=…)
           (DcNode.fetchFile: same-origin GET → loadcsv ingests CSV;
            loaders unchanged — url/upload mechanics already exist)
```

## Key decisions

- **Browser-direct search, server-held credentials for data.** The
  anonymous `find` path needs no account at all (static-site compatible);
  the gated services run through one PHP endpoint that keeps the account
  in `config.ini` — credentials never reach any browser (the account is
  shared per deployment; a per-learner localStorage credential variant
  was rejected: it leaks the shared password into every device and
  complicates the static path).
- **CSV bridge instead of new loaders.** `data/tablefile` (CSV attach-
  ment) + `php/genesisData.php` makes GENESIS data ingestible through the
  existing `loadcsv` node — the repo already routes cross-origin loads
  through JWT-guarded same-origin endpoints (`corsProxy*`, `agentSearch*`
  shapes); `DcNode.fetchFile` resolves relative same-origin URLs and the
  manual-bridge alert path covers logged-out users.
- **Bound instead of paging.** Since `find/find` carries no page/total,
  the search surfaces a bounded list (default `pagelength=50`, maximum
  offered 200) with an honest "weitere Treffer möglich" note rather than
  inventing paging that the API ignores.
- **Single dispatch point.** `ckanSearch()` gains a portal-type switch:
  `type:"ckan"` → existing `ckanPortalSearch`, `type:"genesis"` →
  `destatisSearch()`; GovData's chips/contract are untouched. Search
  chips are NOT extended (category is a tool argument; the pane chip row
  stays GovData/DB-only) — minimal surface, same trace UX.
- **Flat file is the loader format; JSON is the preview format.** The
  tool calls `data/table` (JSON, structured) for the bounded preview and
  hands out `data/tablefile` CSV — the loaders parse CSV with the
  existing umlaut-safe decode path (windows-1252 fallback).

## Security / config

- Credentials ONLY in deployment `config.ini` (`[GENESIS]`
  `username`/`password`); the endpoint never echoes them; the tool result
  and the loader URL contain only the table code and language.
- The PHP endpoint is JWT-gated like `agentSearch.php` (same
  `access.ini`/token pattern) and rate-limits itself via the per-params
  cache (teaching scenarios hitting the same table repeatedly).
- Static-site mode: anonymous search works; `get_genesis_data` returns
  the explicit "server+credentials missing" error — documented in
  `docs/agent-assistant.md` (deployment note), user-visible text in
  de-locale phrasing consistent with the loginNeeded doctrine.

## Out of scope

- Cube/Quader (2D/3D) downloads and chart service — tables suffice for
  the teaching pipeline; the tool surface names tables and statistics
  only.
- Any catalog import, any DB write path, any new node class.
- GENESIS hierarchical category browsing (the `find/find` term search
  covers the workbench use case; the "Meistgesuchte Statistiken" list
  from the landing page can be curated later).
- UI facet chips for GENESIS categories (the model explores; chip row
  complexity stays with the DB/GovData surface).
