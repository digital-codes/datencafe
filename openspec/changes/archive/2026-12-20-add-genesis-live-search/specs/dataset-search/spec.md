# Delta spec — dataset-search (add-genesis-live-search)

## ADDED Requirements

### Requirement: Destatis live portal registry

The dataset template SHALL carry a `destatis` portal entry with
`type: "genesis"` and the ABSOLUTE API base
`https://genesis.destatis.de/genesisWS/rest/2020`, so the portal
dispatcher can route it regardless of API host/redirect behavior of the
web host (`www-genesis.destatis.de` 307-redirects to
`genesis.destatis.de` — verified).

#### Scenario: Portal entry resolves

- **WHEN** a search addresses `portal: "destatis"`
- **THEN** requests go to `genesis.destatis.de/genesisWS/rest/2020/...`
  (never to the redirecting `www-` web host)

### Requirement: Anonymous live term search (find/find)

A `search_datasets` call scoped to the destatis portal SHALL issue a
POST with `application/x-www-form-urlencoded` body (the API answers
415 on JSON bodies — verified) to `find/find` with
`term`/`category`/`pagelength`/`language=de` and NO credentials —
find/find is the only anonymous-open service of the REST API (all
other families answer Code 15 without header credentials). The search
SHALL run browser-direct with a same-origin PHP-proxy fallback where
that proxy exists — identical to the cross-origin read-stack pattern
(CORS origin echo verified in design.md).

#### Scenario: Term search returns table hits

- **WHEN** the search runs for term "Verbraucherpreisindex",
  category "Tabellen"
- **THEN** 200 + `Status.Code 0` and `Tables` rows shaped
  `{Code, Content, Time, Valid}` arrive (e.g. `61111-0001`,
  "Verbraucherpreisindex: Deutschland, Jahre")

#### Scenario: Category scoping

- **WHEN** category "Statistiken" is requested
- **THEN** the `Statistics` array fills (e.g. `61111`,
  "Verbraucherpreisindex für Deutschland") while the other object
  arrays stay null
- **AND** the tool offers `Tabellen` (default) and `Statistiken` only —
  verified: `Zeitreihen` returns Code 0 but empty arrays for probed
  terms and `Variablen` triggers Code 22 ("KATEGORIE … angepasst")

#### Scenario: API warning is not an error

- **WHEN** the API answers with `Status.Type: "Warnung"` (Code 22)
- **THEN** the correction note rides the result (honest note), the
  rows stay usable, and no failure is raised

#### Scenario: Paging bound is honest

- **WHEN** a result count exceeds the requested `pagelength`
- **THEN** the result states a bound note ("weitere Treffer möglich —
  Suchbegriff eingrenzen"), because `find/find` ignores any `page`
  parameter (verified: page=25 returns the identical list) and no
  total-count service exists under `/rest/2020/`

#### Scenario: English corpus available

- **WHEN** `language: "en"` is passed
- **THEN** content arrives in English (e.g. "Turnover index in the
  service sector …") — the API echoes the requested language

### Requirement: Genesis live result contract

Genesis result rows SHALL carry
`{portal: "destatis", id: <table/statistic code>, datasetId, title,
time, valid, search: "genesis-live"}`. A bounded count field SHALL be
absent when the API provides no total; the UI trace badge falls back to
the returned row count (existing `N (live)` behavior). Provenance SHALL
be seeded only from URLs that actually appear in tool results —
genesis search rows carry NO resource url, so they never seed the
provenance registry.

#### Scenario: Live marker separates scopes

- **WHEN** genesis search results are returned
- **THEN** rows carry `search: "genesis-live"` (distinct from
  `search: "db"` and `search: "portal-live"`)

### Requirement: Server-gated data path (get_genesis_data)

A new read-only agent tool `get_genesis_data` SHALL fetch one table by
its exact code (e.g. `61241-0001`) through the same-origin JWT-gated
PHP endpoint `public/php/genesisData.php`, which holds the registered
GENESIS credentials server-side (see design.md) and sends them as
HTTP headers `username`/`password` to the gated API services (the
official transport; all gated families answer Code 15 without those
headers, and the `GAST` guest default is not honored).

#### Scenario: Preview plus loader URL

- **WHEN** `get_genesis_data` runs for a valid table code
- **THEN** the answer contains a bounded preview (≤ 3 rows × ≤ 8
  columns, parsed from the `data/table` `Object.Content` CSV text),
  `rows`/`columns` counts, `loaderUrl` (the same-origin
  `php/genesisData.php` CSV-streaming variant) and `attribution` from
  the API `Copyright` line
- **AND** a subsequent `addNode` + `configureNode(url=…)` succeeds
  byte-for-byte, seeding the provenance registry with the loader URL

#### Scenario: Loader ingestion without new node types

- **WHEN** a `loadcsv` node is configured with the returned loader URL
- **THEN** the standard load stack ingests it (relative same-origin
  URL, JWT-protected endpoint, `DcNode.fetchFile` pattern) — no new
  node class and no loader change
- **AND** the loader receives a clean CSV: the endpoint unzips the
  `data/tablefile` ZIP attachment and strips the 6 flat-file head
  lines (line 5 column header + line 6 caption form the header row)

#### Scenario: Anonymous caller on the gated path

- **WHEN** the PHP endpoint is called without a valid JWT or when the
  deployment carries no `[GENESIS]` credentials (e.g. the static-site
  mode)
- **THEN** the tool result states the exact missing setup (login /
  deployment credentials) and nothing is changed — explicit failure
  with the fix named (invalid-action pattern)
- **AND** the endpoint never exposes the credentials in any response
  and caches downloads per exact parameter set (bounded lifetime)

### Requirement: Honest failure, no cross-scope fallback

Genesis live calls SHALL NOT fall back to the indexed corpus (distinct
scopes, as for the GovData live path). Failures SHALL surface the API
`Status` code/content (e.g. Code 15 "nicht berechtigt …") mapped to a
German tool error naming the setup step, and `data` failures SHALL NOT
mask a successful earlier `find` result as if it were data.

#### Scenario: API outage is explicit

- **WHEN** `find/find` is unreachable during a genesis search
- **THEN** `search_datasets` fails with "GENESIS live search failed …"
  and the trace chip flips to the failure state — it does NOT return
  corpus rows

### Requirement: No catalog import, client read-only

The change SHALL NOT import GENESIS content into the search database
and SHALL NOT add write tools; the portal entry is read-only search +
download (same owner decision as for GovData).

#### Scenario: Read-only portal surface

- **WHEN** the tool manifests are built after this change
- **THEN** no write-capable GENESIS tool and no catalog-import step
  exists; the destatis portal contributes search and download only
