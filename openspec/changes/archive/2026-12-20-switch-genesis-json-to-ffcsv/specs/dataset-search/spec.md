# dataset-search Delta

## MODIFIED Requirements

### Requirement: Server-gated data path (get_genesis_data)

The read-only agent tool `get_genesis_data` SHALL fetch one table by its
exact code (e.g. `61241-0001`) through the same-origin JWT-gated PHP
endpoint `public/php/genesisData.php`, which resolves the registered
GENESIS credentials through the SHARED domain gate library (config.ini
`[DOMAINS]` entry `genesis.destatis.de = userpass:GENESIS` reads the
`[GENESIS]` section) and sends them as HTTP headers `username`/`password`
to the gated API services. The bridge keeps NO disk cache: every gated
call downloads live, serialized under flock (the destatis policy
terminates >3 parallel requests).

The open loader variant `?service=json` SHALL answer a bare record array
derived from the destatis `data/tablefile` export format `ffcsv` —
delivered as a ZIP with exactly one CSV file: one JSON object per data row,
keyed by the ffcsv header tokens (`statistics_code`, `statistics_label`,
`time_code`, `time_label`, `time`, `N_variable_code`, `N_variable_label`,
`N_variable_attribute_code`, `N_variable_attribute_label`, …, `value`,
`value_unit`, `value_variable_code`, `value_variable_label`), with every
category label verbatim, cell values kept as delivered (decimal comma,
destatis NA markers), and the UTF-8 BOM of the CSV stripped. The former
wide `datencsv` normalization (title/head heuristics, Merkmal prefixing,
dedupe suffixes) is retired for this path; the gated preview (`data`),
`find` and `meta` passthroughs stay unchanged.

#### Scenario: Preview plus loader URL

- **WHEN** `get_genesis_data` runs for a valid table code
- **THEN** the answer contains a bounded preview (≤ 3 rows × ≤ 8
  columns, parsed from the `data/table` `Object.Content` CSV text),
  `rows`/`columns` counts, `loaderUrl` (the same-origin
  `php/genesisData.php` `service=json` variant) and `attribution` from
  the API `Copyright` line
- **AND** a subsequent `addNode` + `configureNode(url=…)` succeeds
  byte-for-byte, seeding the provenance registry with the loader URL

#### Scenario: Wide shape replaced by long format

- **WHEN** the loader URL returns a table
- **THEN** the record array holds one row per value in long format — a
  `time` cell plus one attribute code/label pair per classification
  variable — instead of one wide column per category
- **AND** a series over the years (e.g. one row per Bundesland per Jahr)
  is derived downstream by grouping on the label columns, not by reading
  wide columns

#### Scenario: Wide-Merkmal table keeps every column

- **WHEN** a table that the former wide export rendered as one column per
  value (e.g. 82111-0010, one `Bundesländer (…)` column per Land) is
  loaded via the `service=json` loader URL
- **THEN** the Bundesländer appear as their own label dimension: every
  data row carries the `Bundesländer` variable's attribute code and
  verbatim label (e.g. `Thüringen`) plus its own value, with one row per
  (Jahr, Land) — no value is dropped and no column-name suffixes are
  synthesized
- **AND** grouping the long rows on the label columns reproduces every
  series the wide table exposed (35-row/16-Land table answers the same
  information in long format)

#### Scenario: Category labels stay verbatim

- **WHEN** a table whose former `datencsv` export lost category labels
  (e.g. 63911-0005: Geschlecht Insgesamt/Männlich/Weiblich rendered only
  as column-instance suffixes) is loaded via the `service=json` loader
  URL
- **THEN** every data row carries the corresponding
  `N_variable_attribute_label` values verbatim (e.g. `weiblich`,
  `männlich`, `insgesamt`) alongside their codes, and no synthesized
  instance suffixes appear

#### Scenario: Loader ingestion without new node types

- **WHEN** a `loadjson` node is configured with the returned loader URL
- **THEN** the standard load stack ingests it (bare record array,
  `DcNode.fetchFile` pattern, `DataFrame(parsed)` record input) — no new
  node class and no loader change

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

## ADDED Requirements

### Requirement: Large-table time-window splitting

When destatis refuses a `data/tablefile` window (JSON body with
`Status.Code` 98, "Die Tabelle ist zu gross …"), the loader bridge SHALL
split the request along the time axis into `startyear`/`endyear`
windows, each under the ~40,000-value dialog limit, and SHALL answer one
concatenated long table. Window bisection SHALL repeat on refused
sub-windows; a single-year window that still refuses SHALL fail with an
explicit German error naming the table code and the value limit.

#### Scenario: Status-98 refusal triggers the split

- **WHEN** a table over the value limit (e.g. 61111-0006 10-Steller,
  2020+, ~57,000 values) is requested via the `service=json` loader URL
- **THEN** the bridge issues bounded year windows, each answers a ffcsv
  ZIP with the identical header row, and the loader answer is ONE record
  array holding the union of the window rows

#### Scenario: Merged windows are order-stable

- **WHEN** the answer assembles from several year windows
- **THEN** rows share the single ffcsv header and are sorted
  deterministically by `time` and then classifier code columns, so the
  row order does not depend on how many windows were needed

#### Scenario: Single-year overflow fails explicitly

- **WHEN** even a single calendar year of a table exceeds the value
  limit
- **THEN** the bridge answers an explicit German error naming the table
  code, the value limit and the job-queue hint, instead of an empty or
  truncated payload

#### Scenario: Record cap on oversized merged tables

- **WHEN** the concatenation of windows (or a single delivered window)
  would exceed the bridge's record cap (250,000 rows)
- **THEN** the bridge answers the explicit German record-cap error
  naming the cap and the smaller-table hint, never a crashed or
  truncated answer (multi-million-value tables are outside the
  teaching scope)

#### Scenario: Broken or oversized downloads answer verbosely

- **WHEN** a window answer is not a valid ZIP flatfile, a single
  delivered window exceeds the record cap before parsing, "keine
  Objekte" (Code 104) arrives on the primary request, or the bridge
  aborts mid-request (e.g. PHP memory limit)
- **THEN** the user receives an explicit German error naming the table
  code (and, where known, the window, the answer's byte size/ctype/
  head bytes or the reason) — never an empty or silent response
- **AND** a mid-request abort is flagged by the bridge itself as a
  verbose failure JSON (shutdown handler), not as a dropped connection

#### Scenario: Refusal without credentials stays explicit

- **WHEN** the deployment has no GENESIS credentials configured
- **THEN** the existing 503 "Konto nicht konfiguriert" behaviour for the
  gated path applies unchanged; the splitting logic never bypasses the
  credential gate
