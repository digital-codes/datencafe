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
`term`/`category`/`pagelength`/`language=de` and anonymous placeholder
credentials. The search SHALL run browser-direct (CORS verified: the
endpoint echoes the request origin with `Access-Control-Allow-
Credentials: true`) with a same-origin PHP-proxy fallback where that
proxy exists — identical to the cross-origin read-stack pattern.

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
- **AND** `category` accepts `Tabellen` (default) and `Statistiken`;
  further GENESIS categories (Zeitreihen, Variablen) are verified
  during implementation before being offered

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
GENESIS credentials server-side (deployment `config.ini` `[GENESIS]`
section) and POSTs them to the gated API services
(`metadata/statistic`, `data/table`, `data/tablefile`,
`data/timeseries` — all verified 401-gated for anonymous calls). The
tool result SHALL contain: a bounded preview (≤ 3 rows × ≤ 8 columns,
parsed from `data/table` JSON), the loader-friendly same-origin
`php/genesisData.php?...` URL variant that streams the table as CSV
flat file, license/attribution text taken from the API `Copyright`
line, and the row/column count as reported. The PHP endpoint SHALL
cache downloads per exact parameter set (bounded lifetime) and SHALL
NOT expose the credentials in any response.

#### Scenario: Preview plus loader URL

- **WHEN** `get_genesis_data` runs for a valid table code
- **THEN** the answer contains `url` (the same-origin CSV-streaming
  URL, seedable into a `loadcsv` node's `url` option through the
  provenance gate), `rows`, `columns`, `attribution`
- **AND** a subsequent `addNode` + `configureNode(url=...)` succeeds
  byte-for-byte without further network access by the agent

#### Scenario: Loader ingestion without new node types

- **WHEN** a `loadcsv` node is configured with the returned
  genesisData URL
- **THEN** the standard load stack ingests it (relative same-origin
  URL, JWT-protected endpoint, `DcNode.fetchFile` pattern) — no new
  node class and no loader change

#### Scenario: Anonymous caller on the gated path

- **WHEN** the PHP endpoint is called without a valid JWT or when the
  deployment carries no `[GENESIS]` credentials (e.g. the static-site
  mode)
- **THEN** the tool result states the exact missing setup (login /
  deployment credentials) and nothing is changed — explicit failure
  with the fix named (invalid-action pattern)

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
download. The catalog size, update cadence and the flat-file download
form make an import unattractive for the workbench corpus (same owner
decision as for GovData).
