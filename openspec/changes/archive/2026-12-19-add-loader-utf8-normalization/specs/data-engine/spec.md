# Spec Delta

## ADDED Requirements

### Requirement: Loader text acquisition is umlaut-safe UTF-8 normalization

Every file loader that turns bytes into text SHALL decode strictly as UTF-8
first and fall back to windows-1252 when the bytes are not valid UTF-8, so
column names and cell values from single-byte encodings (latin-1 /
windows-1252) arrive as correct Unicode instead of mojibake. This applies to
all acquisition paths — direct URL fetch, login proxy fetch, and upload —
for the loader family: LoadCsv, LoadJson, LoadGeo over their text payloads,
and LoadText as the existing reference (LoadExcel keeps byte-level xlsx
parsing and is asserted as producing clean strings). The normalization SHALL
happen client-side at the TestFetch byte boundary; no server-side re-encoding
is introduced.

#### Scenario: latin-1 CSV column names arrive as proper UTF-8
- **WHEN** a CSV whose header row and values are windows-1252 encoded
  (`Städte`, `Größe`, values with umlauts) is loaded by URL through any
  acquisition path
- **THEN** the resulting DataFrame carries the column names and cell values
  with correct umlauts (`Städte`, `Größe`), not `StÃdte`-style mojibake

#### Scenario: valid UTF-8 input passes through unchanged
- **WHEN** a CSV/JSON/GeoJSON file is valid UTF-8 (with or without BOM)
- **THEN** decoding uses UTF-8 exactly (the fallback never fires) and the
  resulting frame equals the current behavior

#### Scenario: upload path normalizes like the URL path
- **WHEN** the same windows-1252 file is uploaded manually (file picker,
  manual-bridge upload) into a text loader
- **THEN** the columns and cells arrive identically to the URL path

#### Scenario: agent-facing state shows decodable names
- **WHEN** an agent reads node state/preview columns of a latin-1-sourced
  loadcsv to plan a renamecols/selrows configuration
- **THEN** the exposed column names match the real header text byte-for-byte
  (proper UTF-8), so agent option values stay consistent with the data
