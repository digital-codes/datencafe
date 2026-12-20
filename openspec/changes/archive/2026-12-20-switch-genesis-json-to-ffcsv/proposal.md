# Proposal

## Why

The GENESIS loader bridge (`public/php/genesisData.php` `?service=json`) parses
the `data/tablefile` `datencsv` wide export with head-heuristics, and the
destatis export in that format silently drops category labels for repeated
columns: table 63911-0005 (Zeitverwendung) answers columns where the
Geschlecht dimension (Insgesamt/Männlich/Weiblich) is only distinguishable as
instance suffixes "(2)"/"(3)" — the same table renders the labels verbatim in
the GENESIS web dialog. Additionally, tables with more than ~40,000 values
(61111-0006, COICOP 10-Steller) either answer a Status-98 refusal
("Die Tabelle ist zu gross … job=true") or an unpredictable truncated zip —
live probes 2026-12-20 confirmed the ~40k-value limit and that un-split large
requests are NOT reliably answered. The destatis API documentation
(20250505_python_post_logincheck_tablefile_cubefile.pdf, sections "Umgang mit
großen Tabellen" and "Aufteilung in zwei Tabellen entlang der Zeitachse")
prescribes the fix: the long-format `ffcsv` export (stable token headers,
verbatim per-variable attribute labels, always delivered as a ZIP with exactly
one CSV) fetched in time-bounded windows.

## What Changes

- **BREAKING** The open loader bridge `?service=json` switches from the
  `datencsv` wide export to the `ffcsv` long export: the payload stays a bare
  record array (one JSON object per row, ingested by the existing `loadjson`
  node with zero loader changes) but the COLUMNS change from the
  normalized wide shape (`Zeile`, `Merkmal (Wert)` columns) to the ffcsv
  tokens (`statistics_code`, `statistics_label`, `time_code`, `time_label`,
  `time`, `N_variable_code`, `N_variable_label`, `N_variable_attribute_code`,
  `N_variable_attribute_label`, …, `value`, `value_unit`,
  `value_variable_code`, `value_variable_label`) with every category label
  verbatim.
- The `datencsv` head-normalization algorithm (title block, `;`-led head run,
  Merkmal prefixing, dedupe suffixes) in `genesisParseFlatfile` is retired for
  the loader path; ffcsv needs no head heuristics (single header row, BOM
  stripped, decimal-comma values kept verbatim).
- Large tables: when `data/tablefile` answers the Status Code-98 JSON refusals
  ("zu gross …"), the bridge splits the request along the time axis
  (`startyear`/`endyear` windows) and concatenates the per-window CSVs into
  one record array. Window bisection repeats until each window fits; a window
  that stays over the value limit even as a single year fails with an explicit
  German error (the job=true/resultfile queue route is documented as future
  work, not implemented here).
- Split/merged answers keep one identical header row (year windows share the
  ffcsv header) and the merged rows are sorted deterministically
  (`time`, then classifier codes in column order) so the payload does not
  depend on the window geometry.
- Client alignment: the `get_genesis_data` tool description, prompts en/de
  (`bare record array` wording gains the ffcsv shape) and
  `docs/agent-assistant.md` name the new payload columns; recipes teaching
  GENESIS-wide column names are updated.
- Spec sync: the "Server-gated data path (get_genesis_data)" requirement in
  `openspec/specs/dataset-search/spec.md` is modified (ffcsv payload, splitting
  contract); the wide-Merkmal scenarios are replaced by ffcsv label scenarios.

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- `dataset-search`: the GENESIS bridge loader-path requirement changes
  (`service=json` emits ffcsv-derived records; large tables are fetched as
  time-bounded windows and concatenated; Status-98 refusals are handled, not
  surfaced raw).

## Out of Scope

- The queue route (`job=true` + `catalogue/results` + `data/resultfile`):
  asynchronous polling does not fit the synchronous GET bridge; single-year
  tables exceeding the value limit answer the explicit refusal with a hint.
- Splitting along classifier axes (`classifyingvariableN` parameters): only
  the time axis is split, per the destatis documentation.
- The gated preview service (`?service=data`, `data/table` `Object.Content`)
  and `find`/`meta` passthroughs stay as-is.
- No loader/node changes in the Vue app beyond docs/prompts (the record array
  contract is unchanged).
- No PHP unit-test framework introduction; verification stays live-smoke based.

## Impact

- Deployment: `public/php/genesisData.php` redeploys with the app bundle as
  usual; no config keys, no credentials changes.
- Agent/recipes: GENESIS payloads become long-format (tens of attributes per
  row), so agents group/aggregate by the label columns instead of reading
  wide value columns — recipe and prompt updates are part of the change.
