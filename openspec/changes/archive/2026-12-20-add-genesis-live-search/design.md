# Design — add-genesis-live-search

## Verified API digest (probes 2026-12-20, incl. registered account)

| Aspect | Finding |
|---|---|
| Canonical host | `genesis.destatis.de` (`www-` variant 307-redirects; absolute api in the template) |
| OpenAPI spec | `https://genesis.destatis.de/genesisWS/rest/2020/GOJsonApi.json` (full inventory, referenced by the official Swagger UI) |
| Credential transport | **HTTP headers `username` / `password`** on EVERY POST service (OpenAPI header params; the body carries business params only). `logincheck` with header credentials answered "erfolgreich an- und abgemeldet" for the registered account |
| Request form | `POST application/x-www-form-urlencoded` (JSON body → 415); GET methods and SOAP retired 2025-07-15 (official notice) |
| CORS | Origin echo + `Access-Control-Allow-Credentials: true` on `find/find`, `catalogue/*`, `data/table`; **absent on `data/tablefile`** (attachment) → the CSV bridge MUST run server-side |
| Service families | `find/find`, `catalogue/{tables,statistics,timeseries,cubes,variables,values,terms,results,modifieddata,jobs,qualitysigns,*2statistic,*2variable}`, `data/{table,tablefile,timeseries,timeseriesfile,cube,cubefile,result,resultfile,chart2*,map2*}`, `metadata/{table,statistic,cube,timeseries,variable,value}`, `helloworld/{logincheck,whoami}`, `profile/{password,removeResult}` |
| Anonymous behavior | ONLY `find/find` serves anonymously (Code 0 + hits with dummy/absent credentials). `catalogue/*`, `metadata/*`, `data/*` answer `HTTP 401 {Code:15, "Sie sind nicht berechtigt …"}` without header credentials — and the OpenAPI default guest `GAST/GAST` is NOT honored (tested with explicit and absent headers) |
| Envelope | `{Ident:{Service,Method}, Status:{Code,Content,Type}, Parameter:{echo, credentials masked}, Copyright:"© Statistisches Bundesamt (Destatis), 2026"}`; warnings use `Type:"Warnung"` (e.g. Code 22 "KATEGORIE … angepasst") |
| Search | `find/find`: body `term`/`category`/`pagelength`/`language`; verified categories: `Tabellen` (Tables[]), `Statistiken` (Statistics[]); `Zeitreihen` returns Code 0 but empty arrays for the probed term; `Variablen` triggers Code 22 + multi-category mixture → tool enum offers Tabellen + Statistiken only |
| Hits | `Tables: [{Code:"61111-0001", Content:"Verbraucherpreisindex: Deutschland, Jahre", Time:"", Valid:"true"}]`; no `page` parameter anywhere in the OpenAPI (`"page"` appears 0 times) and no total-count service → one bounded shot (default pagelength 50, max offered 200; term "preise" returned 146 of 200) |
| data/table | Default `format:"datencsv"` is forced (the body field is not in the schema — the echo renames it): JSON envelope with `Object.Content` = the WHOLE table as CSV text + `Object.Structure` (Head `{Code, Content, Type, Structure[]}`, Columns[], Rows[]) and `Object.TableLayout`; German decimal commas, `;` delimiter, `.` for missing values |
| data/tablefile | Binary ZIP attachment (`Content-Type: application/zip`, `Content-Disposition: attachment; filename=<code>_<stamp>_<lang>.zip`), inside ONE CSV flat file: 6 head lines — `Tabelle: <code>`, title, statistic, region, line 5 = column header, line 6 = caption (e.g. "2020=100") — data from line 7 |
| Concurrency | `logincheck` documents the policy: more than 3 parallel requests and requests running longer than 15 min are terminated → the PHP endpoint serializes destatis calls and caches |

## Architecture

```
search_datasets(portal:"destatis", query, category?)
        │  browser-direct POST find/find (anonymous, CORS ok, urlencoded)
        │  fallback: genesisApi.php passthrough when a deployment provides it
        ▼
 rows {portal:"destatis", id, datasetId, title, time, valid,
       search:"genesis-live"} + bound note (no page/total in API)
       no url on rows → no provenance seeding

get_genesis_data(code)
        │  GET /php/genesisData.php?name=<code>&…   [JWT]
        ▼  server: header credentials from config.ini [GENESIS]
           data/table  → JSON: parse Object.Content (CSV text)
                         → bounded preview + counts + Copyright line
           data/tablefile → unzip → strip the 6 flat-file head lines
                         → clean CSV, served on a stable same-origin URL
                         (cache per md5(params), bounded TTL)
        ▼
 {preview, rows, columns, time, attribution, loaderUrl}
        └→ addNode(loadcsv) + configureNode(url=loaderUrl)
           (DcNode.fetchFile: same-origin GET; loaders unchanged)
```

## Key decisions

- **Credentials as HTTP headers, held server-side.** The official transport is headers (`username`/`password`) — never body fields. They live in deployment `config.ini` (`[GENESIS]`) and only the PHP endpoint sends them; no browser ever sees the shared account. (A per-learner localStorage variant was considered and rejected: it leaks the shared password and complicates the static path.)
- **Search is anonymous and serverless.** `find/find` is the only open service, needs no credentials, and runs browser-direct — the static-site mode keeps searching GENESIS.
- **CSV bridge, not new loaders.** `data/tablefile` is a ZIP whose CSV carries 6 meta lines (delimiter `;`, decimal commas, `.`=missing). The PHP endpoint unzips and normalizes the head lines (line 5 column header + line 6 caption as the single header row, e.g. "Verbraucherpreisindex (2020=100)"), so the standard `loadcsv` pipeline ingests it; the umlaut-safe decode path (UTF-8/1252) already exists loader-side.
- **Preview from data/table's `Object.Content`** (CSV text in the JSON envelope — no second download), bounded to ≤ 3 rows × ≤ 8 columns in the tool result; `attribution` from the envelope `Copyright` line.
- **Bound instead of paging.** No page/total exists in the REST API; the search surfaces a bounded list with an honest "weitere Treffer möglich — Suchbegriff eingrenzen" note.
- **Rate discipline.** The server policy (logincheck text) caps parallel runs and long requests → the PHP endpoint serializes destatis calls and caches per exact parameter set (teaching scenarios hitting the same table repeatedly).
- **Single dispatch point.** `ckanSearch()` gains a portal-type switch (`type:"genesis"` → `destatisSearch()`); GovData/DB paths stay untouched. No new chips row (category is a tool argument; the pane chip row stays GovData/DB-only) — minimal surface, same trace UX.
- **Honest failure mapping.** Anonymous Code 15 on gated calls (direct browser case without a server) and a missing `[GENESIS]` configuration both map to one German error naming the fix (login/deployment); API warnings (`Status.Type:"Warnung"`, Code 22) pass their correction note into the result instead of looking like an error.

## Security / config

- Credentials only in deployment `config.ini` (`[GENESIS]` `username`/`password`); the endpoint never echoes them (the API's own `Parameter` echo masks them); results and loader URLs contain only the table code.
- `genesisData.php` is JWT-gated like `agentSearch.php` (same `access.ini`/token pattern) and rate-limits itself via the per-params cache.
- Static-site mode: anonymous search works; `get_genesis_data` returns the explicit "server + credentials missing" error — documented in `docs/agent-assistant.md` (deployment note), user-visible text in de-locale phrasing consistent with the loginNeeded doctrine.

## Out of scope

- Cubes/Quader, charts, maps (the `data/chart2*`, `map2*`, `cube*` families) — tables suffice for the teaching pipeline.
- Any catalog import, DB write path, new node class.
- GENESIS hierarchical category browsing (the `find/find` term search covers the workbench use case; the "Meistgesuchte Statistiken" list can be curated later).
- UI facet chips for GENESIS categories (the model explores; chip row complexity stays with the DB/GovData surface).
- Time-series specific services (`data/timeseries*`) — table hits cover the need; the `Zeitreihen` category search returns empty in practice.
