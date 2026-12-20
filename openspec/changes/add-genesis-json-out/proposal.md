# Proposal — add-genesis-json-out

## Why

The GENESIS flat files (datencsv) are not uniform: tables with a WIDE
Merkmal (e.g. 82111-0010, VGR der Länder) put the variable name into
EVERY names cell (`Bundesländer` ×16) and carry the real column labels
as a separate `;`-led row that the flat layout embeds BELOW the head
block. The bridge's current 6-line head-strip therefore

1. builds a header of 16 IDENTICAL names — the `loadcsv` node takes row
   1 as the header and danfo collapses duplicates to the LAST name, so
   learners saw exactly one column, `Thüringen`, and
2. served the label row as a junk data row.

The "flat-csv" format the owner remembered does not exist: verified
live, `format=flatcsv` answers Code 24 ("Das angegebene Format wird
nicht unterstützt"), and `csv` vs `datencsv` differ only in how the
repeated variable name renders (once vs ×16) — both keep the same
misleading row order. `data/table` returns "JSON" only as an envelope
around the SAME flat CSV text; `data/tableblock` (404, not in the REST
2020 family) provides no per-cell JSON either. There is no API-side
escape; the normalization has to happen in the bridge.

Owner decision (2026-12-20): answer with a **JSON service** — the
bridge normalizes the authoritative flat layout server-side and the
client ingests it with the EXISTING `loadjson` node instead of
`loadcsv`; the CSV service stays byte-compatible for narrow tables.

## What changes

- **`genesisData.php` generalizes the head handling** (one helper
  feeding the json output): rows split at the first data line (first
  cell non-empty after the `Tabelle:` line), `;`-led head rows
  collected; a head row with exactly ONE distinct non-empty value beyond
  the label column is a category/Merkmal row and prefixes the labels
  from the last head row (`Bundesländer (Baden-Württemberg)`); otherwise
  the names+captions merge stays as today (61111 shape). The label row
  is part of the head, never a data row.
- **New `?service=json` REPLACES `?service=file`** (owner decision
  2026-12-20: JSON only for genesis): the open CSV loader variant and
  its `text/csv` streaming are REMOVED. `service=json` (open too —
  public derived data, strict param whitelist) answers a BARE RECORD
  ARRAY (one object per row, column names as keys — the app's
  DataFrame class is dflib, which ingests records natively with zero
  loader changes; an envelope object such as danfo's `{data, columns}`
  would mis-parse as a column map). `loadjson` ingests it without any
  loader change.
- **`get_genesis_data` hands the loaderUrl as the `service=json`
  variant** (its preview keeps working as today); the agent prompt
  texts drop the "loadcsv node" wording for "the matching loader node
  (json for GENESIS)".
- Docs/config example updated (service list + the wide-table note); the
  "6 head lines" wording is retired everywhere.

## Impact

- `public/php/genesisData.php` (shared head helper + json service,
  file/csv service retired), `src/services/agentTools.ts` (loaderUrl
  scheme + tool description), `src/assets/agent/prompts.{de,en}.json`,
  docs. No new node, no loader/danfo change, no config keys.
- Spec deltas: dataset-search (the genesis data path gains the json
  service + the generalized head rule; the CSV `file` variant and the
  "6 head lines" scenario are retired).
- Wide tables gain 17 clean columns; all JSON shapes are verified live
  in the smoke.

## Out of scope

- Serving raw API format passthroughs (`csv`/`datencsv` switch) — the
  bridge stays the normalizer.
- Node-side duplicate-column renaming in loadcsv (the JSON route makes
  it unnecessary for the GENESIS path; other CSV sources keep today's
  behavior).
- Transpose support (the `transpose` API param stays out of the
  bridge's form fields).
