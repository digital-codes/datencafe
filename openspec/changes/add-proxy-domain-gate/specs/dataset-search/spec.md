# Delta spec — dataset-search (add-proxy-domain-gate)

## MODIFIED Requirements

### Requirement: Server-gated data path (get_genesis_data)

A new read-only agent tool `get_genesis_data` SHALL fetch one table by
its exact code (e.g. `61241-0001`) through the same-origin JWT-gated
PHP endpoint `public/php/genesisData.php`, which resolves the registered
GENESIS credentials through the SHARED domain gate library (config.ini
`[DOMAINS]` entry `genesis.destatis.de = userpass:GENESIS` reads the
`[GENESIS]` section; see design.md) and sends them as HTTP headers
`username`/`password` to the gated API services (the official
transport; all gated families answer Code 15 without those headers, and
the `GAST` guest default is not honored). The bridge keeps NO disk
cache: every gated call downloads live, serializes under flock
(the destatis policy terminates >3 parallel requests), and the
`genesis_cache` directory plus the `cachedir`/`csvttl` config keys are
removed.

#### Scenario: Preview plus loader URL

- **WHEN** `get_genesis_data` runs for a valid table code
- **THEN** the answer contains a bounded preview (≤ 3 rows × ≤ 8
  columns, parsed from the `data/table` `Object.Content` CSV text),
  `rows`/`columns` counts, `loaderUrl` (the same-origin
  `php/genesisData.php` `service=file` variant) and `attribution` from
  the API `Copyright` line
- **AND** a subsequent `addNode` + `configureNode(url=…)` succeeds
  byte-for-byte, seeding the provenance registry with the loader URL

#### Scenario: Loader ingestion without new node types

- **WHEN** a `loadcsv` node is configured with the returned loader URL
- **THEN** the standard load stack ingests it (relative same-origin
  URL, JWT-protected data bridge, `DcNode.fetchFile` pattern) — no new
  node class and no loader change
- **AND** the loader receives a clean CSV: the endpoint unzips the
  `data/tablefile` ZIP attachment and strips the 6 flat-file head
  lines (line 5 column header + line 6 caption form the header row)

#### Scenario: Live download on every gated call

- **WHEN** the same table code is requested twice
- **THEN** both calls run a real destatis download serialized under
  flock (the second waits at most 20 s or answers 503 "beschäftigt")
- **AND** no `genesis_cache` directory is created or read

#### Scenario: Anonymous caller on the gated path

- **WHEN** the PHP endpoint is called without a valid JWT or when the
  deployment carries no `[DOMAINS]` entry + `[GENESIS]` section (e.g.
  the static-site mode)
- **THEN** the tool result states the exact missing setup (login /
  deployment credentials) and nothing is changed — explicit failure
  with the fix named (invalid-action pattern)
- **AND** the endpoint never exposes the credentials in any response
