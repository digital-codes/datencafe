# Delta spec — dataset-search (add-genesis-json-out)

## MODIFIED Requirements

### Requirement: Server-gated data path (get_genesis_data)

A new read-only agent tool `get_genesis_data` SHALL fetch one table by
its exact code (e.g. `61241-0001`) through the same-origin JWT-gated
PHP endpoint `public/php/genesisData.php`, which resolves the registered
GENESIS credentials through the SHARED domain gate library (config.ini
`[DOMAINS]` entry `genesis.destatis.de = userpass:GENESIS` reads the
`[GENESIS]` section) and sends them as HTTP headers `username`/`password`
to the gated API services. The bridge keeps NO disk cache: every gated
call downloads live, serialized under flock (the destatis policy
terminates >3 parallel requests), serializes under flock, and the
`genesis_cache` directory plus the `cachedir`/`csvttl` config keys are
removed. The flat-file normalization generalizes beyond the 6-line head:
data rows begin at the first line whose first cell is non-empty (after
the `Tabelle:` line), every intervening `;`-led row belongs to the head,
a head row with exactly ONE distinct non-empty value beyond the label
column is a Merkmal/category row whose value PREFIXES the labels of the
last head row, and the names+captions merge covers the remaining two-row
shapes. The loader variant `?service=json` (open, like the retired
`file` variant) answers danfo-shape JSON `{"data": [[…]…], "columns":
[Name, …], "attribution", "title", "code", "language", "rows",
"format": "genesis-json"}` normalized from the same parse; the CSV
loader variant `service=file` is retired — json is the bridge's only
file-emitting service.

#### Scenario: Preview plus loader URL

- **WHEN** `get_genesis_data` runs for a valid table code
- **THEN** the answer contains a bounded preview (≤ 3 rows × ≤ 8
  columns, parsed from the `data/table` `Object.Content` CSV text),
  `rows`/`columns` counts, `loaderUrl` (the same-origin
  `php/genesisData.php` `service=json` variant) and `attribution` from
  the API `Copyright` line
- **AND** a subsequent `addNode` + `configureNode(url=…)` succeeds
  byte-for-byte, seeding the provenance registry with the loader URL

#### Scenario: Wide-Merkmal table keeps every column

- **WHEN** a flat file embeds a Merkmal row (`Bundesländer` repeated in
  every names cell, e.g. table 82111-0010) and the value labels
  (`Baden-Württemberg` … `Thüringen`) as an additional `;`-led head row
- **THEN** the normalized output carries ONE column per value with
  header `Bundesländer (Baden-Württemberg)` … `Bundesländer
  (Thüringen)`, the `Zeile` label column first, the label row is NOT a
  data row, and `rows` counts only real periods
- **AND** the `service=json` answer has `"rows": 35` and the Länder as
  16 distinct columns, so a line over the years yields one series per
  Bundesland

#### Scenario: Loader ingestion without new node types

- **WHEN** a `loadjson` node is configured with the returned loader URL
- **THEN** the standard load stack ingests it (danfo-shaped
  `{data, columns}`, `DcNode.fetchFile` pattern) — no new node class and
  no loader change
- **AND** the CSV loader variant `service=file` answers an explicit
  error (service list: find, data, meta, json — no csv streaming)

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
