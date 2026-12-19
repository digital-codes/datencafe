# Proposal

## Why

Files loaded through the file loader nodes do not reliably arrive as proper
UTF-8 text: column names and cell values from single-byte (windows-1252 /
latin-1) sources show up as mojibake. The owner observed this with real
portal CSVs, and it breaks agent-based configuration downstream — the agent
reads column names from node state/peek and plans against names it cannot
match (umlauts arrive as `Ã¶`, `Ã¼`, ...), so recipes and selrows/renamecols
operations pick wrong or non-existent columns.

The decoding behavior is inconsistent across the loader family today: only
`LoadText` normalizes text safely (strict UTF-8 first, windows-1252
fallback, `src/services/textDecode.ts`). `LoadCsv` decodes bytes with a
lenient UTF-8 decoder (replacement characters, no fallback), `LoadCsv` and
`LoadJson`/`LoadGeo`/`LoadExcel` upload paths read with `file.text()` /
`readAsText` (hardcoded UTF-8), and `TestFetch` hardcodes UTF-8 for the
`csv` and `json` fetch types. The `text` fetch type already proves the
correct pattern: fetch bytes, decode client-side.

## What Changes

- All file loaders acquire TEXT as bytes and normalize with the existing
  umlaut-safe decoder (strict UTF-8, windows-1252 fallback) at every
  byte-to-text boundary:
  - `LoadCsv` (URL load and upload)
  - `LoadJson` (URL load and upload)
  - `LoadGeo` (URL load and upload)
  - `LoadText` already conforms (no change, regression-covered)
  - `LoadExcel` keeps xlsxreader byte parsing (xlsx cells are UTF-8 XML
    internally); regression-covered so parsed column names/cell values stay
    clean strings
- `TestFetch` returns raw bytes for the `csv` and `json` fetch types (same
  discipline the `text` type already documents). The cors proxy path needs
  no change: `corsProxyExec2.php` streams the original bytes, so the
  normalization covers direct, proxy and manual-bridge upload loads alike.
- Column names and cell values derive from the normalized text, so both are
  guaranteed mojibake-free for single-byte encodings.
- Synced surface: node info/function texts and agent docs/recipes that
  describe loader behavior mention the automatic normalization.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `data-engine`: new requirement — loader text acquisition is umlaut-safe
  (strict UTF-8 first, windows-1252 fallback) on ALL byte-to-text boundaries
  of the file loaders (URL, upload, proxy paths), covering column names and
  cell values; displayed peek/table values show correct umlauts.

## Out of Scope

- Server-side (proxy) re-encoding or charset conversion — the proxy already
  streams original bytes; no php changes.
- Byte-order-mark (BOM) stripping beyond what the existing decoder does;
  a BOM-leading UTF-8 file falls into the strict path.
- Repairing already-mangled strings (double-encoded mojibake） inside binary
  formats such as .xlsx cell values; xlsxreader output is asserted, not
  rewritten.
- Encoding detection beyond the two-step strict-UTF-8 → windows-1252
  strategy (no chardet dependency).
- LoadExcel legacy .xls BIFF codepage handling (jszip/xlsxreader scope).
